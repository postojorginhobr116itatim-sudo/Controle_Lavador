const SHEET_LAV = 'Lavagens';
const SHEET_CAD = 'Cadastros';
const LAV_HEADERS = ['ID', 'Placa', 'DataHora', 'Observacao', 'Valor', 'Status', 'DataPagamento', 'Responsavel', 'Lubrificador', 'Servico', 'PagoPor'];
const CAD_HEADERS = ['ID', 'Tipo', 'Nome', 'PIN'];
const ACTIVE_STATUSES = ['AGUARDANDO_LAVAGEM', 'LAVANDO', 'AGUARDANDO_PAGAMENTO'];

function getLavSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_LAV);
  if (!sh) {
    sh = ss.insertSheet(SHEET_LAV);
    sh.appendRow(LAV_HEADERS);
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(LAV_HEADERS);
  } else {
    sh.getRange(1, 1, 1, LAV_HEADERS.length).setValues([LAV_HEADERS]);
  }
  return sh;
}

function getCadSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_CAD);
  if (!sh) {
    sh = ss.insertSheet(SHEET_CAD);
    sh.appendRow(CAD_HEADERS);
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(CAD_HEADERS);
  }
  return sh;
}

function normalizeStatus(raw) {
  const st = String(raw || '').trim().toUpperCase();
  if (st === 'AGUARDANDO_LAVAGEM' || st === 'LAVANDO' || st === 'AGUARDANDO_PAGAMENTO' || st === 'PAGO') {
    return st;
  }
  return 'PAGO';
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  const sh = getLavSheet();
  const values = sh.getDataRange().getValues();
  const records = [];
  for (let i = 1; i < values.length; i++) {
    const [id, placa, dataHora, obs, valor, status, dataPagamento, responsavel, lubrificador, servico, pagoPor] = values[i];
    if (!placa) continue;
    const dt = (dataHora instanceof Date) ? dataHora.toISOString() : String(dataHora || '');
    const dp = (dataPagamento instanceof Date) ? dataPagamento.toISOString() : String(dataPagamento || '');
    const finalSt = normalizeStatus(status);
    records.push({
      id: String(id || i),
      plate: String(placa).toUpperCase().replace(/[^A-Z0-9]/g, ''),
      date: dt,
      obs: String(obs || ''),
      valor: Number(valor) || 0,
      status: finalSt,
      paidAt: dp || (finalSt === 'PAGO' ? dt : ''),
      responsavel: String(responsavel || ''),
      lubrificador: String(lubrificador || ''),
      servico: String(servico || (lubrificador ? 'AMBOS' : 'LAVACAO')).trim().toUpperCase(),
      pagoPor: String(pagoPor || '')
    });
  }
  records.sort((a, b) => new Date(b.paidAt || b.date) - new Date(a.paidAt || a.date));

  const cadSh = getCadSheet();
  const cadVals = cadSh.getDataRange().getValues();
  const cadastros = [];
  for (let i = 1; i < cadVals.length; i++) {
    const [id, tipo, nome, pin] = cadVals[i];
    if (!nome) continue;
    cadastros.push({ id: String(id), tipo: String(tipo), nome: String(nome), pin: String(pin || '') });
  }

  return jsonOut({ ok: true, apiVersion: 6, records, cadastros });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const sh = getLavSheet();

    if (body.action === 'add') {
      const id = body.id ? String(body.id) : ('L' + Date.now());
      const plate = String(body.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (plate.length < 5) return jsonOut({ ok: false, error: 'Placa invalida' });

      // Bloqueio de placa duplicada na fila
      const values = sh.getDataRange().getValues();
      for (let i = 1; i < values.length; i++) {
        const rowPlate = String(values[i][1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const rowSt = normalizeStatus(values[i][5]);
        if (rowPlate === plate && ACTIVE_STATUSES.indexOf(rowSt) !== -1) {
          return jsonOut({ ok: false, error: 'Placa ja esta ativa na fila (' + rowSt + ').' });
        }
      }

      const dateStr = body.date || new Date().toISOString();
      const obs = String(body.obs || '').trim();
      const valor = Number(body.valor) || 0;
      const reqSt = String(body.status || 'AGUARDANDO_LAVAGEM').toUpperCase();
      const status = (reqSt === 'PAGO' || ACTIVE_STATUSES.indexOf(reqSt) !== -1) ? reqSt : 'AGUARDANDO_LAVAGEM';
      const paidAt = status === 'PAGO' ? dateStr : '';
      const responsavel = String(body.responsavel || '').trim();
      const lubrificador = String(body.lubrificador || '').trim();
      const servico = String(body.servico || 'LAVACAO').trim().toUpperCase();
      const pagoPor = status === 'PAGO' ? String(body.pagoPor || '').trim() : '';

      sh.appendRow([id, plate, dateStr, obs, valor, status, paidAt, responsavel, lubrificador, servico, pagoPor]);
      return jsonOut({ ok: true, id, plate, date: dateStr, obs, valor, status, paidAt, responsavel, lubrificador, servico, pagoPor });
    }

    if (body.action === 'status') {
      const targetId = String(body.id || '');
      const newStatus = normalizeStatus(body.status);
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          sh.getRange(i + 1, 6).setValue(newStatus);
          return jsonOut({ ok: true, id: targetId, status: newStatus });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado' });
    }

    if (body.action === 'pay') {
      const targetId = String(body.id || '');
      const paidAt = body.paidAt || new Date().toISOString();
      const pagoPor = String(body.pagoPor || '').trim();
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          sh.getRange(i + 1, 6).setValue('PAGO');
          sh.getRange(i + 1, 7).setValue(paidAt);
          sh.getRange(i + 1, 11).setValue(pagoPor);
          return jsonOut({ ok: true, id: targetId, status: 'PAGO', paidAt, pagoPor });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado' });
    }

    if (body.action === 'edit') {
      const targetId = String(body.id || '');
      const plate = String(body.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (plate.length < 5) return jsonOut({ ok: false, error: 'Placa invalida' });
      const obs = String(body.obs || '').trim();
      const valor = Number(body.valor) || 0;
      const status = normalizeStatus(body.status);
      const responsavel = String(body.responsavel || '').trim();
      const lubrificador = String(body.lubrificador || '').trim();
      const servico = String(body.servico || 'LAVACAO').trim().toUpperCase();
      const pagoPor = String(body.pagoPor || '').trim();

      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          const row = i + 1;
          const prevPaidAt = values[i][6];
          const paidAt = status === 'PAGO'
            ? (prevPaidAt ? (prevPaidAt instanceof Date ? prevPaidAt.toISOString() : String(prevPaidAt)) : new Date().toISOString())
            : '';
          const finalPagoPor = status === 'PAGO' ? pagoPor : '';
          sh.getRange(row, 2).setValue(plate);
          sh.getRange(row, 4).setValue(obs);
          sh.getRange(row, 5).setValue(valor);
          sh.getRange(row, 6).setValue(status);
          sh.getRange(row, 7).setValue(paidAt);
          sh.getRange(row, 8).setValue(responsavel);
          sh.getRange(row, 9).setValue(lubrificador);
          sh.getRange(row, 10).setValue(servico);
          sh.getRange(row, 11).setValue(finalPagoPor);
          return jsonOut({ ok: true, id: targetId });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado' });
    }

    if (body.action === 'delete') {
      const targetId = String(body.id || '');
      const values = sh.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (String(values[i][0]) === targetId) {
          sh.deleteRow(i + 1);
          return jsonOut({ ok: true });
        }
      }
      return jsonOut({ ok: false, error: 'Registro nao encontrado' });
    }

    if (body.action === 'cad_save') {
      const cadSh = getCadSheet();
      const list = Array.isArray(body.cadastros) ? body.cadastros : [];
      cadSh.clearContents();
      cadSh.appendRow(CAD_HEADERS);
      list.forEach(item => {
        cadSh.appendRow([String(item.id), String(item.tipo), String(item.nome), String(item.pin || '')]);
      });
      return jsonOut({ ok: true, count: list.length });
    }

    return jsonOut({ ok: false, error: 'Acao desconhecida' });
  } finally {
    lock.releaseLock();
  }
}
