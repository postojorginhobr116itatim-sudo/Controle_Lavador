window.CL_CONFIG = {
  DEFAULT_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwaH4cxKr3Q-4wVxWGj0s3uIDLiIWIwvYcpgjOnWRB2QuFW91q6f-505bKHffzqUdvlEQ/exec',
  CFG_KEY: 'controle_lavacoes_cfg_v4',
  CAD_KEY: 'controle_lavacoes_cad_v7',
  SESSION_KEY: 'controle_lavacoes_session_v7',
  TOKEN_KEY: 'controle_lavacoes_token_v7',
  MS_PER_DAY: 86400000,
  MS_12H: 12 * 3600000,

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
    try {
      const raw = localStorage.getItem(this.CAD_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  },

  saveCadastros(list) {
    try { localStorage.setItem(this.CAD_KEY, JSON.stringify(list || [])); } catch (e) {}
  },

  loadToken() {
    try { return sessionStorage.getItem(this.TOKEN_KEY) || ''; } catch (e) { return ''; }
  },

  saveToken(token) {
    try {
      if (token) sessionStorage.setItem(this.TOKEN_KEY, token);
      else sessionStorage.removeItem(this.TOKEN_KEY);
    } catch (e) {}
  },

  loadSession() {
    try {
      const raw = sessionStorage.getItem(this.SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  },

  saveSession(user) {
    try {
      if (user) sessionStorage.setItem(this.SESSION_KEY, JSON.stringify({ id: user.id, nome: user.nome, tipo: user.tipo }));
      else sessionStorage.removeItem(this.SESSION_KEY);
    } catch (e) {}
  },

  clearAuth() {
    this.saveToken('');
    this.saveSession(null);
  }
};
