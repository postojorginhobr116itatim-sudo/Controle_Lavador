window.CL_CONFIG = {
  DEFAULT_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwaH4cxKr3Q-4wVxWGj0s3uIDLiIWIwvYcpgjOnWRB2QuFW91q6f-505bKHffzqUdvlEQ/exec',
  CFG_KEY: 'controle_lavacoes_cfg_v4',
  CAD_KEY: 'controle_lavacoes_cad_v5',
  SESSION_KEY: 'controle_lavacoes_session_v5',
  MS_PER_DAY: 86400000,
  MS_12H: 12 * 3600000,
  DEFAULT_CADASTROS: [
    { id: 'admin', tipo: 'SUPER', nome: 'Admin', pin: '9999' }
  ],

  loadAppConfig() {
    try {
      const raw = localStorage.getItem(this.CFG_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          url: String(p.url || this.DEFAULT_SCRIPT_URL || '').trim(),
          validityDays: Math.max(1, Math.min(365, Math.floor(Number(p.validityDays) || 30)))
        };
      }
    } catch (e) {}
    return { url: this.DEFAULT_SCRIPT_URL, validityDays: 30 };
  },

  saveAppConfig(cfg) {
    try { localStorage.setItem(this.CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  },

  loadCadastros() {
    let list = null;
    try {
      const raw = localStorage.getItem(this.CAD_KEY);
      list = raw ? JSON.parse(raw) : null;
    } catch (e) {}
    if (!Array.isArray(list) || list.length === 0) {
      list = this.DEFAULT_CADASTROS.map(x => ({ ...x }));
    }
    if (!list.some(c => c.tipo === 'SUPER')) {
      list.unshift({ id: 'admin', tipo: 'SUPER', nome: 'Admin', pin: '9999' });
    }
    return list;
  },

  saveCadastros(list) {
    try { localStorage.setItem(this.CAD_KEY, JSON.stringify(list)); } catch (e) {}
  },

  loadSession(cadastros) {
    try {
      const id = sessionStorage.getItem(this.SESSION_KEY);
      if (id) return cadastros.find(u => u.id === id) || null;
    } catch (e) {}
    return null;
  },

  saveSession(user) {
    try {
      if (user) sessionStorage.setItem(this.SESSION_KEY, user.id);
      else sessionStorage.removeItem(this.SESSION_KEY);
    } catch (e) {}
  }
};
