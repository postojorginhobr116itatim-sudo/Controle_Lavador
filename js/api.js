window.CL_API = {
  CACHE_RECORDS_KEY: 'controle_lavacoes_records_cache_v7',
  OUTBOX_KEY: 'controle_lavacoes_outbox_v7',
  _flushing: false,

  hasUrl(cfg) {
    return Boolean(cfg && cfg.url && cfg.url.startsWith('https://script.google.com/'));
  },

  loadCachedRecords() {
    try {
      const raw = localStorage.getItem(this.CACHE_RECORDS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  },

  saveCachedRecords(records) {
    try { localStorage.setItem(this.CACHE_RECORDS_KEY, JSON.stringify(records || [])); } catch (e) {}
  },

  loadOutbox() {
    try {
      const raw = localStorage.getItem(this.OUTBOX_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  },

  saveOutbox(list) {
    try { localStorage.setItem(this.OUTBOX_KEY, JSON.stringify(list || [])); } catch (e) {}
  },

  getPendingCount() {
    return this.loadOutbox().length;
  },

  enqueue(payload) {
    const outbox = this.loadOutbox();
    const copy = Object.assign({}, payload);
    delete copy.token; // token atual é anexado na hora de sincronizar
    outbox.push({ qid: 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), payload: copy, createdAt: new Date().toISOString() });
    this.saveOutbox(outbox);
    this.applySingleToCache(copy);
    return outbox.length;
  },

  applySingleToCache(payload) {
    const records = this.loadCachedRecords();
    const a = payload.action;
    if (a === 'add') {
      if (!records.some(r => String(r.id) === String(payload.id))) {
        records.unshift({
          id: String(payload.id),
          plate: CL_UTILS.normalizePlate(payload.plate),
          date: payload.date || new Date().toISOString(),
          obs: payload.obs || '',
          valor: Number(payload.valor) || 0,
          status: CL_UTILS.normalizeStatus(payload.status || 'AGUARDANDO_LAVAGEM'),
          paidAt: payload.paidAt || '',
          responsavel: String(payload.responsavel || '').trim(),
          lubrificador: String(payload.lubrificador || '').trim(),
          servico: String(payload.servico || 'LAVACAO').trim().toUpperCase(),
          pagoPor: String(payload.pagoPor || '').trim(),
          pendingSync: true
        });
      }
    } else if (a === 'status') {
      const r = records.find(x => String(x.id) === String(payload.id));
      if (r) { r.status = CL_UTILS.normalizeStatus(payload.status); r.pendingSync = true; }
    } else if (a === 'pay') {
      const r = records.find(x => String(x.id) === String(payload.id));
      if (r) { r.status = 'PAGO'; r.paidAt = payload.paidAt || new Date().toISOString(); r.pagoPor = String(payload.pagoPor || '').trim(); r.formaPgto = String(payload.formaPgto || '').trim(); r.pendingSync = true; }
    } else if (a === 'edit') {
      const r = records.find(x => String(x.id) === String(payload.id));
      if (r) {
        r.plate = CL_UTILS.normalizePlate(payload.plate);
        r.valor = Number(payload.valor) || 0;
        r.servico = String(payload.servico || 'LAVACAO').trim().toUpperCase();
        r.status = CL_UTILS.normalizeStatus(payload.status);
        r.responsavel = String(payload.responsavel || '').trim();
        r.pagoPor = String(payload.pagoPor || '').trim();
        r.lubrificador = String(payload.lubrificador || '').trim();
        r.obs = String(payload.obs || '').trim();
        r.pendingSync = true;
      }
    } else if (a === 'transfer_pending') {
      const ids = Array.isArray(payload.recordIds) ? payload.recordIds.map(String) : [];
      const next = String(payload.nextChefe || '').trim();
      records.forEach(r => {
        if (ids.includes(String(r.id)) && CL_UTILS.isActiveInQueue(r.status)) {
          r.responsavel = next;
          r.pendingSync = true;
        }
      });
    } else if (a === 'delete') {
      const idx = records.findIndex(x => String(x.id) === String(payload.id));
      if (idx !== -1) records.splice(idx, 1);
    }
    this.saveCachedRecords(records);
  },

  applyOutboxOnTop(records) {
    const outbox = this.loadOutbox();
    if (!outbox.length) return records;
    const copy = records.map(r => Object.assign({}, r));
    outbox.forEach(item => {
      const p = item.payload || {};
      if (p.action === 'add' && !copy.some(r => String(r.id) === String(p.id))) {
        copy.unshift({
          id: String(p.id),
          plate: CL_UTILS.normalizePlate(p.plate),
          date: p.date || new Date().toISOString(),
          obs: p.obs || '',
          valor: Number(p.valor) || 0,
          status: CL_UTILS.normalizeStatus(p.status || 'AGUARDANDO_LAVAGEM'),
          paidAt: p.paidAt || '',
          responsavel: String(p.responsavel || '').trim(),
          lubrificador: String(p.lubrificador || '').trim(),
          servico: String(p.servico || 'LAVACAO').trim().toUpperCase(),
          pagoPor: String(p.pagoPor || '').trim(),
          pendingSync: true
        });
      } else if (p.action === 'status') {
        const r = copy.find(x => String(x.id) === String(p.id));
        if (r) { r.status = CL_UTILS.normalizeStatus(p.status); r.pendingSync = true; }
      } else if (p.action === 'pay') {
        const r = copy.find(x => String(x.id) === String(p.id));
        if (r) { r.status = 'PAGO'; r.paidAt = p.paidAt || new Date().toISOString(); r.pagoPor = String(p.pagoPor || '').trim(); r.formaPgto = String(p.formaPgto || '').trim(); r.pendingSync = true; }
      } else if (p.action === 'edit') {
        const r = copy.find(x => String(x.id) === String(p.id));
        if (r) {
          r.plate = CL_UTILS.normalizePlate(p.plate);
          r.valor = Number(p.valor) || 0;
          r.servico = String(p.servico || 'LAVACAO').trim().toUpperCase();
          r.status = CL_UTILS.normalizeStatus(p.status);
          r.responsavel = String(p.responsavel || '').trim();
          r.pagoPor = String(p.pagoPor || '').trim();
          r.lubrificador = String(p.lubrificador || '').trim();
          r.obs = String(p.obs || '').trim();
          r.pendingSync = true;
        }
      } else if (p.action === 'delete') {
        const idx = copy.findIndex(x => String(x.id) === String(p.id));
        if (idx !== -1) copy.splice(idx, 1);
      }
    });
    return copy;
  },

  isNetworkError(err) {
    if (!navigator.onLine) return true;
    const msg = String(err && err.message || '');
    return err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg);
  },

  async _sendRaw(url, payload) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.ok) {
      const apiErr = new Error((data && data.error) || 'Erro ao gravar na planilha');
      apiErr.isServerRejection = true;
      apiErr.authRequired = Boolean(data && data.authRequired);
      throw apiErr;
    }
    return data;
  },

  async fetchPublicUsers(url) {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}t=${Date.now()}`, { method: 'GET' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.ok) throw new Error('Resposta inválida');
    if (Array.isArray(data.users)) return { apiVersion: Number(data.apiVersion) || 0, users: data.users };
    if (Array.isArray(data.cadastros)) {
      return { apiVersion: Number(data.apiVersion) || 0, users: data.cadastros.filter(c => c.tipo === 'CHEFE' || c.tipo === 'CAIXA').map(c => ({ id: c.id, tipo: c.tipo, nome: c.nome })) };
    }
    return { apiVersion: Number(data.apiVersion) || 0, users: [] };
  },

  async login(url, userId, pin) {
    const data = await this._sendRaw(url, { action: 'login', userId, pin });
    CL_CONFIG.saveToken(data.token);
    CL_CONFIG.saveSession(data.user);
    return data;
  },

  async logout(url) {
    const token = CL_CONFIG.loadToken();
    CL_CONFIG.clearAuth();
    if (token && url) {
      try { await this._sendRaw(url, { action: 'logout', token }); } catch (e) {}
    }
  },

  async flushOutbox(url) {
    const token = CL_CONFIG.loadToken();
    if (this._flushing || !navigator.onLine || !token) return { synced: 0, remaining: this.getPendingCount() };
    const outbox = this.loadOutbox();
    if (!outbox.length) return { synced: 0, remaining: 0 };

    this._flushing = true;
    let synced = 0;
    const remaining = [];
    try {
      for (let i = 0; i < outbox.length; i++) {
        const item = outbox[i];
        try {
          await this._sendRaw(url, Object.assign({ token }, item.payload));
          synced++;
        } catch (err) {
          if (err.authRequired) {
            remaining.push(...outbox.slice(i));
            break;
          }
          if (err.isServerRejection) continue;
          remaining.push(...outbox.slice(i));
          break;
        }
      }
      this.saveOutbox(remaining);
      return { synced, remaining: remaining.length };
    } finally {
      this._flushing = false;
    }
  },

  async fetchAll(url) {
    const token = CL_CONFIG.loadToken();
    if (!token) {
      return { apiVersion: 7, records: [], cadastros: null, authRequired: true, offline: false, pendingCount: this.getPendingCount(), syncedCount: 0 };
    }
    if (!navigator.onLine) {
      return { apiVersion: 7, records: this.applyOutboxOnTop(this.loadCachedRecords()), cadastros: null, offline: true, pendingCount: this.getPendingCount(), syncedCount: 0 };
    }

    try {
      const flushRes = await this.flushOutbox(url);
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetch(`${url}${sep}token=${encodeURIComponent(token)}&t=${Date.now()}`, { method: 'GET' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || !data.ok) {
        if (data && (data.authRequired || data.error === 'SESSION_EXPIRED')) {
          return { apiVersion: Number(data.apiVersion) || 7, records: [], cadastros: null, authRequired: true, offline: false, pendingCount: this.getPendingCount(), syncedCount: 0 };
        }
        throw new Error('Resposta inválida da planilha');
      }

      const records = Array.isArray(data.records) ? data.records.map(r => {
        const st = CL_UTILS.normalizeStatus(r.status);
        return {
          id: String(r.id),
          plate: CL_UTILS.normalizePlate(r.plate),
          date: r.date,
          obs: r.obs || '',
          valor: Number(r.valor) || 0,
          status: st,
          paidAt: r.paidAt || (st === 'PAGO' ? r.date : ''),
          responsavel: String(r.responsavel || '').trim(),
          lubrificador: String(r.lubrificador || '').trim(),
          servico: String(r.servico || (r.lubrificador ? 'AMBOS' : 'LAVACAO')).trim().toUpperCase(),
          pagoPor: String(r.pagoPor || '').trim(),
          formaPgto: String(r.formaPgto || '').trim(),
          pendingSync: false
        };
      }) : [];

      this.saveCachedRecords(records);

      const cadastros = Array.isArray(data.cadastros) ? data.cadastros : null;
      return {
        apiVersion: Number(data.apiVersion) || 0,
        records: this.applyOutboxOnTop(records),
        cadastros,
        offline: false,
        authRequired: false,
        pendingCount: this.getPendingCount(),
        syncedCount: flushRes.synced
      };
    } catch (err) {
      return { apiVersion: 7, records: this.applyOutboxOnTop(this.loadCachedRecords()), cadastros: null, offline: true, pendingCount: this.getPendingCount(), syncedCount: 0 };
    }
  },

  async post(url, payload) {
    const token = CL_CONFIG.loadToken();
    const withToken = Object.assign({ token }, payload);
    if (!navigator.onLine) {
      const pendingCount = this.enqueue(payload);
      return { ok: true, queued: true, pendingCount };
    }
    try {
      const data = await this._sendRaw(url, withToken);
      return Object.assign({ queued: false }, data);
    } catch (err) {
      if (!err.isServerRejection && this.isNetworkError(err)) {
        const pendingCount = this.enqueue(payload);
        return { ok: true, queued: true, pendingCount };
      }
      throw err;
    }
  },

  addRecord(url, rec) { return this.post(url, Object.assign({ action: 'add' }, rec)); },
  updateStatus(url, id, status) { return this.post(url, { action: 'status', id, status }); },
  confirmPayment(url, id, pagoPor, formaPgto) { return this.post(url, { action: 'pay', id, paidAt: new Date().toISOString(), pagoPor: String(pagoPor || ''), formaPgto: String(formaPgto || '') }); },
  editRecord(url, rec) { return this.post(url, Object.assign({ action: 'edit' }, rec)); },
  deleteRecord(url, id) { return this.post(url, { action: 'delete', id }); },
  saveCadastros(url, cadastros) { return this.post(url, { action: 'cad_save', cadastros }); },
  saveReceiptConfig(url, config) { return this.post(url, { action: 'save_receipt_config', config }); },
  transferPending(url, nextChefe, recordIds) {
    return this.post(url, { action: 'transfer_pending', nextChefe, recordIds: Array.isArray(recordIds) ? recordIds : [] });
  },
  async changeMyPin(url, oldPin, newPin) {
    if (!navigator.onLine) throw new Error('Conecte-se à internet para alterar sua senha.');
    const token = CL_CONFIG.loadToken();
    return this._sendRaw(url, { action: 'change_my_pin', token, oldPin, newPin });
  },

  updateOfflineBanner(el, isOffline, pendingCount) {
    if (!el) return;
    if (isOffline || pendingCount > 0) {
      el.classList.remove('hidden');
      if (isOffline && pendingCount > 0) {
        el.className = 'bg-slate-800 text-amber-300 border-b border-slate-700 px-4 py-2 text-center text-xs font-semibold';
        el.textContent = `Sem internet · Modo offline ativo · ${pendingCount} ${pendingCount === 1 ? 'ação pendente' : 'ações pendentes'} para sincronizar`;
      } else if (isOffline) {
        el.className = 'bg-slate-800 text-slate-200 border-b border-slate-700 px-4 py-2 text-center text-xs font-semibold';
        el.textContent = 'Sem internet · Modo offline ativo (exibindo últimos dados salvos neste aparelho)';
      } else {
        el.className = 'bg-amber-100 text-amber-900 border-b border-amber-300 px-4 py-2 text-center text-xs font-semibold';
        el.textContent = `${pendingCount} ${pendingCount === 1 ? 'ação pendente' : 'ações pendentes'} para enviar à planilha...`;
      }
    } else {
      el.classList.add('hidden');
    }
  }
};
