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
    const list = Array.isArray(records) ? records : [];
    try {
      localStorage.setItem(this.CACHE_RECORDS_KEY, JSON.stringify(list));
    } catch (e) {
      // Se estourar cota do localStorage, mantém toda a fila ativa + 250 pagos mais recentes
      try {
        const active = list.filter(r => CL_UTILS.isActiveInQueue(r.status));
        const recentPaid = list.filter(r => !CL_UTILS.isActiveInQueue(r.status)).slice(0, 250);
        localStorage.setItem(this.CACHE_RECORDS_KEY, JSON.stringify(active.concat(recentPaid)));
      } catch (e2) {}
    }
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

  _applyPayloadToList(list, p) {
    const a = p.action;
    if (a === 'add') {
      if (!list.some(r => String(r.id) === String(p.id))) {
        list.unshift({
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
      }
    } else if (a === 'status') {
      const r = list.find(x => String(x.id) === String(p.id));
      if (r) { r.status = CL_UTILS.normalizeStatus(p.status); r.pendingSync = true; }
    } else if (a === 'pay') {
      const r = list.find(x => String(x.id) === String(p.id));
      if (r) {
        r.status = 'PAGO';
        r.paidAt = p.paidAt || new Date().toISOString();
        r.pagoPor = String(p.pagoPor || '').trim();
        r.pendingSync = true;
      }
    } else if (a === 'edit') {
      const r = list.find(x => String(x.id) === String(p.id));
      if (r) {
        r.plate = CL_UTILS.normalizePlate(p.plate);
        r.valor = Number(p.valor) || 0;
        r.servico = String(p.servico || 'LAVACAO').trim().toUpperCase();
        if (p.status) r.status = CL_UTILS.normalizeStatus(p.status);
        r.responsavel = String(p.responsavel || '').trim();
        if (typeof p.pagoPor !== 'undefined') r.pagoPor = String(p.pagoPor || '').trim();
        r.lubrificador = String(p.lubrificador || '').trim();
        r.obs = String(p.obs || '').trim();
        r.pendingSync = true;
      }
    } else if (a === 'transfer_pending') {
      const ids = Array.isArray(p.recordIds) ? p.recordIds.map(String) : [];
      const next = String(p.nextChefe || '').trim();
      list.forEach(r => {
        if (ids.includes(String(r.id)) && CL_UTILS.isActiveInQueue(r.status)) {
          r.responsavel = next;
          r.pendingSync = true;
        }
      });
    } else if (a === 'delete') {
      const idx = list.findIndex(x => String(x.id) === String(p.id));
      if (idx !== -1) list.splice(idx, 1);
    }
  },

  applySingleToCache(payload) {
    const records = this.loadCachedRecords();
    this._applyPayloadToList(records, payload);
    this.saveCachedRecords(records);
  },

  applyOutboxOnTop(records) {
    const outbox = this.loadOutbox();
    if (!outbox.length) return records;
    const copy = records.map(r => Object.assign({}, r));
    outbox.forEach(item => this._applyPayloadToList(copy, item.payload || {}));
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
    const config = data.config && typeof data.config === 'object' ? data.config : null;
    const tutorials = Array.isArray(data.tutorials) ? data.tutorials : [];
    if (Array.isArray(data.users)) {
      return { apiVersion: Number(data.apiVersion) || 0, users: data.users, tutorials, config };
    }
    if (Array.isArray(data.cadastros)) {
      return {
        apiVersion: Number(data.apiVersion) || 0,
        users: data.cadastros.filter(c => c.tipo === 'CHEFE' || c.tipo === 'CAIXA').map(c => ({ id: c.id, tipo: c.tipo, nome: c.nome })),
        tutorials: data.cadastros.filter(c => /^TUTORIAL_/i.test(c.tipo) && c.pin),
        config
      };
    }
    return { apiVersion: Number(data.apiVersion) || 0, users: [], tutorials, config };
  },

  async login(url, userId, pin, options = {}) {
    const data = await this._sendRaw(url, { action: 'login', userId, pin });
    const persist = Boolean(options.persist);
    CL_CONFIG.saveToken(data.token, { persist, exp: data.exp });
    CL_CONFIG.saveSession(data.user, { persist });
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
    if (this._flushing || !navigator.onLine || !token) return { synced: 0, remaining: this.getPendingCount(), rejected: [] };
    const outbox = this.loadOutbox();
    if (!outbox.length) return { synced: 0, remaining: 0, rejected: [] };

    this._flushing = true;
    let synced = 0;
    const remaining = [];
    const rejected = [];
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
          if (err.isServerRejection) {
            rejected.push({
              action: item.payload && item.payload.action,
              plate: item.payload && item.payload.plate,
              error: err.message
            });
            continue;
          }
          remaining.push(...outbox.slice(i));
          break;
        }
      }
      this.saveOutbox(remaining);
      return { synced, remaining: remaining.length, rejected };
    } finally {
      this._flushing = false;
    }
  },

  async _fetchListData(url, token, loadAll) {
    try {
      return await this._sendRaw(url, { action: 'list', token, all: Boolean(loadAll) });
    } catch (err) {
      // Compatibilidade caso o usuário ainda esteja com o Apps Script v7 (sem action 'list')
      if (err.isServerRejection && !err.authRequired && /desconhecida/i.test(err.message || '')) {
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(`${url}${sep}token=${encodeURIComponent(token)}&t=${Date.now()}`, { method: 'GET' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || !data.ok) {
          const e2 = new Error((data && data.error) || 'Resposta inválida da planilha');
          e2.isServerRejection = true;
          e2.authRequired = Boolean(data && (data.authRequired || data.error === 'SESSION_EXPIRED'));
          throw e2;
        }
        return data;
      }
      throw err;
    }
  },

  async fetchAll(url, options = {}) {
    const loadAll = Boolean(options.loadAll);
    const token = CL_CONFIG.loadToken();
    if (!token) {
      return { apiVersion: 8, records: [], cadastros: null, config: null, authRequired: true, offline: false, pendingCount: this.getPendingCount(), syncedCount: 0, rejectedOutbox: [] };
    }
    if (!navigator.onLine) {
      return { apiVersion: 8, records: this.applyOutboxOnTop(this.loadCachedRecords()), cadastros: null, config: null, offline: true, pendingCount: this.getPendingCount(), syncedCount: 0, rejectedOutbox: [] };
    }

    try {
      const flushRes = await this.flushOutbox(url);
      let data;
      try {
        data = await this._fetchListData(url, token, loadAll);
      } catch (err) {
        if (err.authRequired) {
          return { apiVersion: 8, records: [], cadastros: null, config: null, authRequired: true, offline: false, pendingCount: this.getPendingCount(), syncedCount: flushRes.synced, rejectedOutbox: flushRes.rejected };
        }
        throw err;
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
          pendingSync: false
        };
      }) : [];

      this.saveCachedRecords(records);

      const cadastros = Array.isArray(data.cadastros) ? data.cadastros : null;
      const config = data.config && typeof data.config === 'object' ? data.config : null;
      return {
        apiVersion: Number(data.apiVersion) || 0,
        records: this.applyOutboxOnTop(records),
        cadastros,
        config,
        hasMoreHistory: Boolean(data.hasMoreHistory),
        hiddenOlderCount: Number(data.hiddenOlderCount) || 0,
        historyWindowDays: Number(data.historyWindowDays) || 90,
        offline: false,
        authRequired: false,
        pendingCount: this.getPendingCount(),
        syncedCount: flushRes.synced,
        rejectedOutbox: flushRes.rejected
      };
    } catch (err) {
      return { apiVersion: 8, records: this.applyOutboxOnTop(this.loadCachedRecords()), cadastros: null, config: null, offline: true, pendingCount: this.getPendingCount(), syncedCount: 0, rejectedOutbox: [] };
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
  confirmPayment(url, id, pagoPor) { return this.post(url, { action: 'pay', id, paidAt: new Date().toISOString(), pagoPor: String(pagoPor || '') }); },
  editRecord(url, rec) { return this.post(url, Object.assign({ action: 'edit' }, rec)); },
  deleteRecord(url, id) { return this.post(url, { action: 'delete', id }); },

  async saveCadastros(url, cadastros) {
    const data = await this.post(url, { action: 'cad_save', cadastros });
    if (data && data.token) {
      const isPersisted = Boolean(localStorage.getItem(CL_CONFIG.TOKEN_KEY));
      CL_CONFIG.saveToken(data.token, { persist: isPersisted, exp: data.exp });
    }
    return data;
  },

  async saveConfig(url, config) {
    if (!navigator.onLine) throw new Error('Conecte-se à internet para salvar as configurações na planilha.');
    const token = CL_CONFIG.loadToken();
    return this._sendRaw(url, Object.assign({ action: 'config_save', token }, config));
  },

  transferPending(url, nextChefe, recordIds) {
    return this.post(url, { action: 'transfer_pending', nextChefe, recordIds: Array.isArray(recordIds) ? recordIds : [] });
  },

  async changeMyPin(url, oldPin, newPin) {
    if (!navigator.onLine) throw new Error('Conecte-se à internet para alterar sua senha.');
    const token = CL_CONFIG.loadToken();
    const data = await this._sendRaw(url, { action: 'change_my_pin', token, oldPin, newPin });
    if (data && data.token) {
      const isPersisted = Boolean(localStorage.getItem(CL_CONFIG.TOKEN_KEY));
      CL_CONFIG.saveToken(data.token, { persist: isPersisted, exp: data.exp });
    }
    return data;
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
