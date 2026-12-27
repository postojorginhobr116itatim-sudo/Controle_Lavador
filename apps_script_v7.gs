const SHEET_LAV = 'Lavagens';
const SHEET_CAD = 'Cadastros';
const LAV_HEADERS = ['ID', 'Placa', 'DataHora', 'Observacao', 'Valor', 'Status', 'DataPagamento', 'Responsavel', 'Lubrificador', 'Servico', 'PagoPor'];
const CAD_HEADERS = ['ID', 'Tipo', 'Nome', 'PIN'];
const ACTIVE_STATUSES = ['AGUARDANDO_LAVAGEM', 'LAVANDO', 'AGUARDANDO_PAGAMENTO'];
const TOKEN_TTL_MS = 18 * 3600 * 1000; // 18h (cobre turno de 12h com folga)
const TOKEN_SECRET_PROP = 'CL_TOKEN_SECRET_V8';
const LEGACY_TOKEN_PREFIX = 'TOK_';
const DEFAULT_ADMIN_PIN = '9999'; // Troque imediatamente no painel Admin -> Cadastros
const DEFAULT_VALIDITY_DAYS = 30;
const DEFAULT_HISTORY_DAYS = 90;
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_SECONDS = 300; // 5 minutos
const API_VERSION = 8;

function getLavSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_LAV);
  if (!sh) {
    sh = ss.insertSheet(SHEET_LAV);
    sh.appendRow(LAV_HEADERS);
    return sh;
  }
  const lastRow = sh.getLastRow();
  if (lastRow === 0) {
    sh.appendRow(LAV_HEADERS);
    return sh;
  }
  // Evita escrita na planilha a cada leitura: só atualiza cabeçalho se faltar coluna
  if (sh.getLastColumn() < LAV_HEADERS.length) {
    sh.getRange(1, 1, 1, LAV_HEADERS.length).setValues([LAV_HEADERS]);
  }
  return sh;
}

function getCadSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_CAD);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CAD);
    sh.getRange(1, 1, 2, CAD_HEADERS.length).setValues([
      CAD_HEADERS,
      ['admin', 'SUPER', 'Admin', hashPin(DEFAULT_ADMIN_PIN)]
    ]);
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 2, CAD_HEADERS.length).setValues([
      CAD_HEADERS,
      ['admin', 'SUPER', 'Admin', hashPin(DEFAULT_ADMIN_PIN)]
    ]);
  }
  return sh;
}

// =========================================================================
// HASHING DE PIN (SHA-256 + SALT) COM MIGRAÇÃO TRANSPARENTE DE PINS ANTIGOS
// =========================================================================

function bytesToHex(bytes) {
  return bytes.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function sha256Hex(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytesToHex(digest);
}

function isHashedPin(pinStr) {
  return /^sha256\$[a-f0-9]+\$[a-f0-9]{64}$/i.test(String(pinStr || '').trim());
}

function hashPin(plainPin) {
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const hash = sha256Hex(salt + ':' + String(plainPin));
  return 'sha256$' + salt + '$' + hash;
}

function verifyPin(plainPin, storedPin) {
  const stored = String(storedPin || '').trim();
  const plain = String(plainPin || '').trim();
  if (!stored || !plain) return false;
  if (isHashedPin(stored)) {
    const parts = stored.split('$');
    const expected = sha256Hex(parts[1] + ':' + plain);
    return constantTimeEqual(expected, parts[2]);
  }
  return constantTimeEqual(stored, plain);
}

function constantTimeEqual(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

function pinVersionTag(storedPin) {
  return sha256Hex('pv:' + String(storedPin || '')).slice(0, 12);
}

// =========================================================================
// TOKENS STATELESS ASSINADOS COM HMAC-SHA256 (ZERO VAZAMENTO EM PROPERTIES)
// =========================================================================

function getTokenSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty(TOKEN_SECRET_PROP);
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty(TOKEN_SECRET_PROP, secret);
    cleanupLegacyTokens(props);
  }
  return secret;
}

function cleanupLegacyTokens(props) {
  try {
    const all = props.getProperties();
    Object.keys(all).forEach(k => {
      if (k.indexOf(LEGACY_TOKEN_PREFIX) === 0) {
        props.deleteProperty(k);
      }
    });
  } catch (e) {}
}

function signTokenPayload(payloadB64) {
  const sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getTokenSecret());
  return Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
}

function createSessionToken(user) {
  const session = {
    id: user.id,
    nome: user.nome,
    tipo: user.tipo,
    pv: pinVersionTag(user.pin),
    jti: Utilities.getUuid().slice(0, 12),
    exp: Date.now() + TOKEN_TTL_MS
  };
  const payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(session)).replace(/=+$/, '');
  const sig = signTokenPayload(payloadB64);
  return { token: payloadB64 + '.' + sig, session };
}

function verifyToken(token, rawCad) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = signTokenPayload(payloadB64);
  if (!constantTimeEqual(sig, expectedSig)) return null;

  try {
    const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(payloadB64)).getDataAsString('UTF-8');
    const session = JSON.parse(decoded);
    if (!session || !session.exp || Date.now() > session.exp) return null;

    // Verifica revogação explícita (logout)
    if (session.jti) {
      const revoked = CacheService.getScriptCache().get('REV_' + session.jti);
      if (revoked) return null;
    }

    // Valida se usuário ainda existe e se o PIN não foi alterado (revogação imediata)
    if (Array.isArray(rawCad)) {
      const target = session.tipo === 'SUPER'
        ? rawCad.find(c => c.tipo === 'SUPER')
        : rawCad.find(c => c.id === session.id && c.tipo === session.tipo);
      if (!target) return null;
      if (session.pv && pinVersionTag(target.pin) !== session.pv) return null;
      session.nome = target.nome;
    }

    return session;
  } catch (e) {
    return null;
  }
}

function revokeToken(token) {
  if (!token || typeof token !== 'string') return;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return;
    const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8');
    const session = JSON.parse(decoded);
    if (session && session.jti) {
      // CacheService suporta até 21600s (6h); sessões mais longas também podem ser invalidadas mudando PIN
      CacheService.getScriptCache().put('REV_' + session.jti, '1', 21600);
    }
  } catch (e) {}
}

// =========================================================================
// PROTEÇÃO CONTRA FORÇA BRUTA NO LOGIN (CACHE SERVICE)
// =========================================================================

function getLoginLockKey(userId) {
  return 'LFAIL_' + String(userId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function isLoginLocked(userId) {
  try {
    const count = Number(CacheService.getScriptCache().get(getLoginLockKey(userId)) || 0);
    return count >= MAX_LOGIN_ATTEMPTS;
  } catch (e) {
    return false;
  }
}

function recordLoginFailure(userId) {
  try {
    const cache = CacheService.getScriptCache();
    const key = getLoginLockKey(userId);
    const next = Number(cache.get(key) || 0) + 1;
    cache.put(key, String(next), LOGIN_LOCK_SECONDS);
    return next;
  } catch (e) {
    return 1;
  }
}

function clearLoginFailures(userId) {
  try {
    CacheService.getScriptCache().remove(getLoginLockKey(userId));
  } catch (e) {}
}

// =========================================================================
// LEITURA E CONFIGURAÇÕES
// =========================================================================

function readCadastrosRaw() {
  const cadSh = getCadSheet();
  const cadVals = cadSh.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < cadVals.length; i++) {
    const [id, tipo, nome, pin] = cadVals[i];
    if (!nome && !tipo) continue;
    list.push({
      rowIndex: i + 1,
      id: String(id),
      tipo: String(tipo || '').trim().toUpperCase(),
      nome: String(nome || '').trim(),
      pin: String(pin || '').trim()
    });
  }
  if (!list.some(c => c.tipo === 'SUPER')) {
    list.unshift({ rowIndex: -1, id: 'admin', tipo: 'SUPER', nome: 'Admin', pin: DEFAULT_ADMIN_PIN });
  }
  return list;
}

function extractConfig(rawCad) {
  const row = rawCad.find(c => c.tipo === 'CONFIG' && c.id === 'cfg_validity_days');
  const days = row ? Math.max(1, Math.min(365, Math.floor(Number(row.pin) || DEFAULT_VALIDITY_DAYS))) : DEFAULT_VALIDITY_DAYS;
  return { validityDays: days };
}

function isTutorialTipo(tipo) {
  return tipo === 'TUTORIAL_CHEFE' || tipo === 'TUTORIAL_CAIXA' || tipo === 'TUTORIAL_ADMIN';
}

function sanitizeCadastros(rawList, role) {
  const isAdmin = role === 'SUPER';
  return rawList
    .filter(c => c.tipo !== 'CONFIG' && (isAdmin || c.tipo !== 'SUPER'))
    .map(c => {
      const isPrice = c.tipo === 'PRECO_LAV' || c.tipo === 'PRECO_LUB';
      const isTut = isTutorialTipo(c.tipo);
      return {
        id: c.id,
        tipo: c.tipo,
        nome: c.nome,
        // Preços e links de vídeos trafegam no campo pin; PINs de login NUNCA saem do servidor
        pin: (isPrice || isTut) ? c.pin : '',
        hasPin: !isPrice && !isTut && c.tipo !== 'LUBRIFICADOR' && Boolean(c.pin)
      };
    });
}

function normalizeStatus(raw) {
  const st = String(raw || '').trim().toUpperCase();
  if (st === 'AGUARDANDO_LAVAGEM' || st === 'LAVANDO' || st === 'AGUARDANDO_PAGAMENTO' || st === 'PAGO') {
    return st;
  }
  return 'PAGO';
}

function writeCadastrosAtomic(cadSh, items) {
  const rows = [CAD_HEADERS].concat(items.map(item => [item.id, item.tipo, item.nome, item.pin]));
  const prevLastRow = cadSh.getLastRow();
  cadSh.getRange(1, 1, rows.length, CAD_HEADERS.length).setValues(rows);
  if (prevLastRow > rows.length) {
    cadSh.getRange(rows.length + 1, 1, prevLastRow - rows.length, CAD_HEADERS.length).clearContent();
  }
}

function readRecordsPayload(session, rawCad, loadAll) {
  const cfg = extractConfig(rawCad);
  const sh = getLavSheet();
  const values = sh.getDataRange().getValues();
  const now = Date.now();
  const dNow = new Date();
  const monthStart = new Date(dNow.getFullYear(), dNow.getMonth(), 1).getTime();
  const windowDays = Math.max(DEFAULT_HISTORY_DAYS, cfg.validityDays + 15);
  const cutoffTs = Math.min(monthStart, now - windowDays * 86400000);

  const records = [];
  let hiddenOlderCount = 0;

  for (let i = 1; i < values.length; i++) {
    const [id, placa, dataHora, obs, valor, status, dataPagamento, responsavel, lubrificador, servico, pagoPor] = values[i];
    if (!placa) continue;
    const dt = (dataHora instanceof Date) ? dataHora.toISOString() : String(dataHora || '');
    const dp = (dataPagamento instanceof Date) ? dataPagamento.toISOString() : String(dataPagamento || '');
    const finalSt = normalizeStatus(status);
    const effectivePaidAt = dp || (finalSt === 'PAGO' ? dt : '');

    if (!loadAll && finalSt === 'PAGO') {
      const ts = new Date(effectivePaidAt || dt).getTime();
      if (!isNaN(ts) && ts < cutoffTs) {
        hiddenOlderCount++;
        continue;
      }
    }

    records.push({
      id: String(id || i),
      plate: String(placa).toUpperCase().replace(/[^A-Z0-9]/g, ''),
      date: dt,
      obs: String(obs || ''),
      valor: Number(valor) || 0,
      status: finalSt,
      paidAt: effectivePaidAt,
      responsavel: String(responsavel || ''),
      lubrificador: String(lubrificador || ''),
      servico: String(servico || (lubrificador ? 'AMBOS' : 'LAVACAO')).trim().toUpperCase(),
      pagoPor: String(pagoPor || '')
    });
  }

  records.sort((a, b) => new Date(b.paidAt || b.date) - new Date(a.paidAt || a.date));

  return {
    ok: true,
    apiVersion: API_VERSION,
    user: { id: session.id, nome: session.nome, tipo: session.tipo },
    config: cfg,
    records,
    hasMoreHistory: hiddenOlderCount > 0,
    hiddenOlderCount,
    historyWindowDays: windowDays,
    cadastros: sanitizeCadastros(rawCad, session.tipo)
  };
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// =========================================================================
// ENDPOINTS HTTP
// =========================================================================

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const token = String(params.token || '').trim();
  const rawCad = readCadastrosRaw();
  const cfg = extractConfig(rawCad);

  // Sem token: devolve APENAS a lista pública de nomes (Chefes e Caixas), config e links de vídeos tutoriais.
  if (!token) {
    const publicUsers = rawCad
      .filter(c => c.tipo === 'CHEFE' || c.tipo === 'CAIXA')
      .map(c => ({ id: c.id, tipo: c.tipo, nome: c.nome }));
    const tutorials = rawCad
      .filter(c => isTutorialTipo(c.tipo) && c.pin)
      .map(c => ({ id: c.id, tipo: c.tipo, nome: c.nome, pin: c.pin }));
    return jsonOut({ ok: true, apiVersion: API_VERSION, authRequired: true, config: cfg, users: publicUsers, tutorials });
  }

  // Fallback de compatibilidade (preferencialmente use POST action: 'list')
  const session = verifyToken(token, rawCad);
  if (!session) {
    return jsonOut({ ok: false, apiVersion: API_VERSION, authRequired: true, error: 'SESSION_EXPIRED' });
  }

  const loadAll = String(params.all || '') === '1' || String(params.all || '') === 'true';
  return jsonOut(readRecordsPayload(session, rawCad, loadAll));
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonOut({ ok: false, error: 'JSON invalido.' });
  }
  const action = String(body.action || '');

  // LEITURA AUTENTICADA VIA POST (sem expor token na URL e sem precisar de lock de escrita)
  if (action === 'list') {
    const rawCad = readCadastrosRaw();
    const session = verifyToken(String(body.token || '').trim(), rawCad);
    if (!session) {
      return jsonOut({ ok: false, apiVersion: API_VERSION, authRequired: true, error: 'SESSION_EXPIRED' });
    }
    return jsonOut(readRecordsPayload(session, rawCad, Boolean(body.all)));
  }

  // LOGOUT (não precisa de lock de planilha)
  if (action === 'logout') {
    revokeToken(String(body.token || '').trim());
    return jsonOut({ ok: true });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rawCad = readCadastrosRaw();

    // LOGIN (com rate limit anti força-bruta e migração transparente para SHA-256)
    if (action === 'login') {
      const userId = String(body.userId || '').trim();
      const pin = String(body.pin || '').trim();
      if (!userId || !pin) {
        return jsonOut({ ok: false, error: 'Informe usuario e PIN.' });
      }
      if (isLoginLocked(userId)) {
        return jsonOut({ ok: false, error: 'Muitas tentativas incorretas. Aguarde 5 minutos e tente novamente.' });
      }
      const target = userId === 'admin'
        ? rawCad.find(c => c.tipo === 'SUPER')
        : rawCad.find(c => c.id === userId && (c.tipo === 'CHEFE' || c.tipo === 'CAIXA'));

      if (!target || !verifyPin(pin, target.pin)) {
        const fails = recordLoginFailure(userId);
        const remaining = Math.max(0, MAX_LOGIN_ATTEMPTS - fails);
        const msg = remaining > 0
          ? 'PIN incorreto ou usuario invalido.'
          : 'Muitas tentativas incorretas. Aguarde 5 minutos e tente novamente.';
        return jsonOut({ ok: false, error: msg });
      }

      clearLoginFailures(userId);

      // Migração transparente: se o PIN ainda estava em texto puro na planilha, converte para SHA-256 + salt
      if (!isHashedPin(target.pin) && target.rowIndex > 1) {
        const hashed = hashPin(pin);
        getCadSheet().getRange(target.rowIndex, 4).setValue(hashed);
        target.pin = hashed;
      }

      const { token, session } = createSessionToken(target);
      return jsonOut({
        ok: true,
        apiVersion: API_VERSION,
        token,
        exp: session.exp,
        user: { id: session.id, nome: session.nome, tipo: session.tipo },
        config: extractConfig(rawCad)
      });
    }

    // TODAS AS DEMAIS AÇÕES EXIGEM TOKEN VÁLIDO
    const session = verifyToken(String(body.token || '').trim(), rawCad);
    if (!session) {
      return jsonOut({ ok: false, apiVersion: API_VERSION, authRequired: true, error: 'SESSION_EXPIRED' });
    }

    const isAdmin = session.tipo === 'SUPER';
    const sh = getLavSheet();

    if (action === 'add') {
      const id = body.id ? String(body.id) : ('L' + Date.now());
      const plate = String(body.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const minPlateLen = isAdmin ? 5 : 7;
      if (plate.length < minPlateLen) return jsonOut({ ok: false, error: 'Placa invalida.' });

      const values = sh.getDataRange().getValues();
      for (let i = 1; i < values.length; i++) {
        // Idempotência para retries offline com mesmo ID
        if (String(values[i][0]) === id) {
          return jsonOut({ ok: true, id, duplicateId: true });
        }
        const rowPlate = String(values[i][1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const rowSt = normalizeStatus(values[i][5]);
        if (rowPlate === plate && ACTIVE_STATUSES.indexOf(rowSt) !== -1) {
          return jsonOut({ ok: false, error: 'Placa ja esta ativa na fila (' + rowSt + ').' });
        }
      }

      const dateStr = body.date || new Date().toISOString();
      const obs = String(body.obs || '').trim();
      const valor = Number(body.valor) || 0;
      if (valor <= 0) return jsonOut({ ok: false, error: 'Valor deve ser maior que zero.' });

      const reqSt = String(body.status || 'AGUARDANDO_LAVAGEM').toUpperCase();
      // Apenas Admin pode lançar um registro já como PAGO diretamente
      let status = 'AGUARDANDO_LAVAGEM';
      if (ACTIVE_STATUSES.indexOf(reqSt) !== -1) {
        status = reqSt;
      } else if (reqSt === 'PAGO' && isAdmin) {
        status = 'PAGO';
      }

      const paidAt = status === 'PAGO' ? dateStr : '';
      let responsavel = String(body.responsavel || '').trim();
      if (!responsavel && session.tipo === 'CHEFE') {
        responsavel = session.nome;
      }
      const lubrificador = String(body.lubrificador || '').trim();
      const servicoRaw = String(body.servico || 'LAVACAO').trim().toUpperCase();
      const servico = (servicoRaw === 'LUBRIFICACAO' || servicoRaw === 'AMBOS') ? servicoRaw : 'LAVACAO';
      const pagoPor = status === 'PAGO' ? String(body.pagoPor || session.nome || '').trim() : '';

      sh.appendRow([id, plate, dateStr, obs, valor, status, paidAt, responsavel, lubrificador, servico, pagoPor]);
      return jsonOut({ ok: true, id, plate, date: dateStr, obs, valor, status, paidAt, responsavel, lubrificador, servico, pagoPor });
    }

    if (action === 'status') {
      const targetId = String(body.id || '');
      const newStatus = normalizeStatus(body.status);
      if (newStatus === 'PAGO') {
        return jsonOut({ ok: false, error: 'Use a confirmacao de pagamento para marcar como PAGO.' });
      }
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          const curSt = normalizeStatus(values[i][5]);
          if (curSt === 'PAGO' && !isAdmin) {
            return jsonOut({ ok: false, error: 'Lancamento ja foi pago e nao pode voltar para a fila.' });
          }
          sh.getRange(i + 1, 6).setValue(newStatus);
          return jsonOut({ ok: true, id: targetId, status: newStatus });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado.' });
    }

    if (action === 'pay') {
      const targetId = String(body.id || '');
      const paidAt = body.paidAt || new Date().toISOString();
      const pagoPor = String(session.nome || body.pagoPor || '').trim();
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          const curSt = normalizeStatus(values[i][5]);
          if (curSt === 'PAGO') {
            return jsonOut({ ok: false, error: 'Este lancamento ja estava marcado como PAGO.' });
          }
          const row = i + 1;
          sh.getRange(row, 6, 1, 2).setValues([['PAGO', paidAt]]);
          sh.getRange(row, 11).setValue(pagoPor);
          return jsonOut({ ok: true, id: targetId, status: 'PAGO', paidAt, pagoPor });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado.' });
    }

    // TROCAR PRÓPRIA SENHA / PIN (Chefe, Caixa ou Admin) — revoga tokens antigos e devolve novo token
    if (action === 'change_my_pin') {
      const oldPin = String(body.oldPin || '').trim();
      const newPin = String(body.newPin || '').trim();
      if (!oldPin || newPin.length < 4) {
        return jsonOut({ ok: false, error: 'A nova senha deve ter pelo menos 4 caracteres.' });
      }
      const cadSh = getCadSheet();
      const cadVals = cadSh.getDataRange().getValues();
      for (let i = 1; i < cadVals.length; i++) {
        const rowId = String(cadVals[i][0] || '');
        const rowTipo = String(cadVals[i][1] || '').trim().toUpperCase();
        const isTarget = isAdmin ? rowTipo === 'SUPER' : rowId === session.id;
        if (isTarget) {
          const currentPin = String(cadVals[i][3] || '').trim();
          if (!verifyPin(oldPin, currentPin)) {
            return jsonOut({ ok: false, error: 'Senha atual incorreta.' });
          }
          const hashed = hashPin(newPin);
          cadSh.getRange(i + 1, 4).setValue(hashed);
          const refreshed = createSessionToken({
            id: rowId,
            nome: String(cadVals[i][2] || session.nome).trim(),
            tipo: rowTipo,
            pin: hashed
          });
          return jsonOut({ ok: true, token: refreshed.token, exp: refreshed.session.exp });
        }
      }
      return jsonOut({ ok: false, error: 'Usuario nao encontrado.' });
    }

    // PASSAGEM DE TURNO (restrito a Chefe ou Admin)
    if (action === 'transfer_pending') {
      if (session.tipo !== 'CHEFE' && !isAdmin) {
        return jsonOut({ ok: false, error: 'Apenas Chefe ou Admin pode transferir turno.' });
      }
      const nextChefe = String(body.nextChefe || '').trim();
      const ids = Array.isArray(body.recordIds) ? body.recordIds.map(String) : [];
      if (!nextChefe) {
        return jsonOut({ ok: false, error: 'Selecione o proximo chefe de pista.' });
      }
      const validChefe = rawCad.some(c => c.tipo === 'CHEFE' && c.nome === nextChefe);
      if (!validChefe) {
        return jsonOut({ ok: false, error: 'Chefe de destino nao encontrado nos cadastros.' });
      }
      const values = sh.getDataRange().getValues();
      let transferred = 0;
      for (let i = 1; i < values.length; i++) {
        const rowId = String(values[i][0] || '');
        const rowSt = normalizeStatus(values[i][5]);
        const rowResp = String(values[i][7] || '').trim();
        const isTarget = ids.length ? ids.indexOf(rowId) !== -1 : (rowResp === session.nome);
        if (isTarget && ACTIVE_STATUSES.indexOf(rowSt) !== -1) {
          const prevResp = rowResp || session.nome;
          const prevObs = String(values[i][3] || '').trim();
          const tag = 'Turno: ' + prevResp + ' -> ' + nextChefe;
          const newObs = prevObs ? (prevObs + ' | ' + tag) : tag;
          const row = i + 1;
          sh.getRange(row, 4).setValue(newObs);
          sh.getRange(row, 8).setValue(nextChefe);
          transferred++;
        }
      }
      return jsonOut({ ok: true, transferred, nextChefe });
    }

    if (action === 'edit') {
      const targetId = String(body.id || '');
      const plate = String(body.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const minPlateLen = isAdmin ? 5 : 7;
      if (plate.length < minPlateLen) return jsonOut({ ok: false, error: 'Placa invalida.' });
      const obsRaw = String(body.obs || '').trim();
      const valor = Number(body.valor) || 0;
      if (valor <= 0) return jsonOut({ ok: false, error: 'Valor deve ser maior que zero.' });
      const responsavel = String(body.responsavel || '').trim();
      const lubrificador = String(body.lubrificador || '').trim();
      const servicoRaw = String(body.servico || 'LAVACAO').trim().toUpperCase();
      const servico = (servicoRaw === 'LUBRIFICACAO' || servicoRaw === 'AMBOS') ? servicoRaw : 'LAVACAO';

      const values = sh.getDataRange().getValues();
      let targetIdx = -1;
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) { targetIdx = i; break; }
      }
      if (targetIdx === -1) return jsonOut({ ok: false, error: 'Registro nao encontrado.' });

      const currentStatus = normalizeStatus(values[targetIdx][5]);
      // Chefe e Caixa só podem editar lançamentos ainda abertos na fila (não pagos)
      if (!isAdmin && ACTIVE_STATUSES.indexOf(currentStatus) === -1) {
        return jsonOut({ ok: false, error: 'Apenas o Admin pode editar lancamentos ja pagos.' });
      }

      const status = isAdmin ? normalizeStatus(body.status || currentStatus) : currentStatus;
      if (ACTIVE_STATUSES.indexOf(status) !== -1) {
        for (let i = 1; i < values.length; i++) {
          if (i === targetIdx) continue;
          const rPlate = String(values[i][1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
          const rSt = normalizeStatus(values[i][5]);
          if (rPlate === plate && ACTIVE_STATUSES.indexOf(rSt) !== -1) {
            return jsonOut({ ok: false, error: 'Ja existe outro registro ativo na fila para esta placa.' });
          }
        }
      }

      const row = targetIdx + 1;
      const origId = values[targetIdx][0];
      const origDate = values[targetIdx][2];
      const prevPaidAt = values[targetIdx][6];
      const prevPagoPor = String(values[targetIdx][10] || '').trim();
      const paidAt = status === 'PAGO'
        ? (prevPaidAt ? (prevPaidAt instanceof Date ? prevPaidAt.toISOString() : String(prevPaidAt)) : new Date().toISOString())
        : '';
      const finalPagoPor = status === 'PAGO' ? (isAdmin ? String(body.pagoPor || '').trim() : prevPagoPor) : '';
      const auditTag = !isAdmin ? ('Edit: ' + session.nome) : '';
      const finalObs = (!isAdmin && obsRaw.indexOf(auditTag) === -1)
        ? (obsRaw ? obsRaw + ' | ' + auditTag : auditTag)
        : obsRaw;

      // Atualiza toda a linha em uma única chamada (muito mais rápido)
      sh.getRange(row, 1, 1, LAV_HEADERS.length).setValues([[
        origId, plate, origDate, finalObs, valor, status, paidAt, responsavel, lubrificador, servico, finalPagoPor
      ]]);
      return jsonOut({ ok: true, id: targetId });
    }

    // =========================================================================
    // AÇÕES EXCLUSIVAS DO ADMIN (SUPER)
    // =========================================================================
    if (!isAdmin) {
      return jsonOut({ ok: false, error: 'Acesso restrito ao Admin.' });
    }

    if (action === 'delete') {
      const targetId = String(body.id || '');
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          sh.deleteRow(i + 1);
          return jsonOut({ ok: true });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado.' });
    }

    if (action === 'config_save') {
      const days = Math.max(1, Math.min(365, Math.floor(Number(body.validityDays) || DEFAULT_VALIDITY_DAYS)));
      const cadSh = getCadSheet();
      const items = rawCad.filter(c => !(c.tipo === 'CONFIG' && c.id === 'cfg_validity_days')).map(c => ({
        id: c.id, tipo: c.tipo, nome: c.nome, pin: c.pin
      }));
      items.push({ id: 'cfg_validity_days', tipo: 'CONFIG', nome: 'validityDays', pin: String(days) });
      writeCadastrosAtomic(cadSh, items);
      return jsonOut({ ok: true, config: { validityDays: days } });
    }

    if (action === 'cad_save') {
      const existingMap = {};
      rawCad.forEach(c => { existingMap[c.id] = c; });
      const configRows = rawCad.filter(c => c.tipo === 'CONFIG').map(c => ({
        id: c.id, tipo: c.tipo, nome: c.nome, pin: c.pin
      }));

      const cadSh = getCadSheet();
      const list = Array.isArray(body.cadastros) ? body.cadastros : [];
      let adminPinChanged = false;
      let newAdminObj = null;

      const merged = list
        .filter(item => String(item.tipo || '').trim().toUpperCase() !== 'CONFIG')
        .map(item => {
          const id = String(item.id);
          const tipo = String(item.tipo || '').trim().toUpperCase();
          const nome = String(item.nome || '').trim();
          const incomingPin = String(item.pin || '').trim();
          const isPrice = tipo === 'PRECO_LAV' || tipo === 'PRECO_LUB';
          const isTut = isTutorialTipo(tipo);
          const isLub = tipo === 'LUBRIFICADOR';
          let finalPin = '';
          if (isPrice || isTut) {
            finalPin = incomingPin;
          } else if (isLub) {
            finalPin = '';
          } else if (incomingPin) {
            finalPin = isHashedPin(incomingPin) ? incomingPin : hashPin(incomingPin);
            if (tipo === 'SUPER') adminPinChanged = true;
          } else {
            finalPin = existingMap[id] ? existingMap[id].pin : '';
          }
          const obj = { id, tipo, nome, pin: finalPin };
          if (tipo === 'SUPER') newAdminObj = obj;
          return obj;
        });

      if (!merged.some(c => c.tipo === 'SUPER')) {
        const oldAdmin = rawCad.find(c => c.tipo === 'SUPER');
        newAdminObj = oldAdmin
          ? { id: oldAdmin.id, tipo: oldAdmin.tipo, nome: oldAdmin.nome, pin: oldAdmin.pin }
          : { id: 'admin', tipo: 'SUPER', nome: 'Admin', pin: hashPin(DEFAULT_ADMIN_PIN) };
        merged.unshift(newAdminObj);
      }

      const finalRows = merged.concat(configRows);
      writeCadastrosAtomic(cadSh, finalRows);

      const resp = { ok: true, count: merged.length, cadastros: sanitizeCadastros(merged, 'SUPER') };
      if (adminPinChanged && newAdminObj) {
        const refreshed = createSessionToken(newAdminObj);
        resp.token = refreshed.token;
        resp.exp = refreshed.session.exp;
      }
      return jsonOut(resp);
    }

    return jsonOut({ ok: false, error: 'Acao desconhecida.' });
  } finally {
    lock.releaseLock();
  }
}
