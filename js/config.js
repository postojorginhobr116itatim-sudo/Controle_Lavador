window.CL_CONFIG = {
  DEFAULT_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwaH4cxKr3Q-4wVxWGj0s3uIDLiIWIwvYcpgjOnWRB2QuFW91q6f-505bKHffzqUdvlEQ/exec',
  CFG_KEY: 'controle_lavacoes_cfg_v4',
  CAD_KEY: 'controle_lavacoes_cad_v7',
  SESSION_KEY: 'controle_lavacoes_session_v7',
  TOKEN_KEY: 'controle_lavacoes_token_v7',
  TOKEN_EXP_KEY: 'controle_lavacoes_token_exp_v8',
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

  _isPersistedExpired() {
    try {
      const exp = Number(localStorage.getItem(this.TOKEN_EXP_KEY) || 0);
      return exp > 0 && Date.now() > exp;
    } catch (e) {
      return false;
    }
  },

  loadToken() {
    try {
      const ssTok = sessionStorage.getItem(this.TOKEN_KEY);
      if (ssTok) return ssTok;
      if (this._isPersistedExpired()) {
        this.clearAuth();
        return '';
      }
      return localStorage.getItem(this.TOKEN_KEY) || '';
    } catch (e) {
      return '';
    }
  },

  saveToken(token, options = {}) {
    const persist = Boolean(options.persist);
    const exp = Number(options.exp) || (Date.now() + 18 * 3600000);
    try {
      if (token) {
        sessionStorage.setItem(this.TOKEN_KEY, token);
        if (persist) {
          localStorage.setItem(this.TOKEN_KEY, token);
          localStorage.setItem(this.TOKEN_EXP_KEY, String(exp));
        } else {
          localStorage.removeItem(this.TOKEN_KEY);
          localStorage.removeItem(this.TOKEN_EXP_KEY);
        }
      } else {
        sessionStorage.removeItem(this.TOKEN_KEY);
        localStorage.removeItem(this.TOKEN_KEY);
        localStorage.removeItem(this.TOKEN_EXP_KEY);
      }
    } catch (e) {}
  },

  loadSession() {
    try {
      const ssRaw = sessionStorage.getItem(this.SESSION_KEY);
      if (ssRaw) return JSON.parse(ssRaw);
      if (this._isPersistedExpired()) {
        this.clearAuth();
        return null;
      }
      const lsRaw = localStorage.getItem(this.SESSION_KEY);
      return lsRaw ? JSON.parse(lsRaw) : null;
    } catch (e) {
      return null;
    }
  },

  saveSession(user, options = {}) {
    const persist = Boolean(options.persist);
    try {
      if (user) {
        const clean = JSON.stringify({ id: user.id, nome: user.nome, tipo: user.tipo });
        sessionStorage.setItem(this.SESSION_KEY, clean);
        if (persist) localStorage.setItem(this.SESSION_KEY, clean);
        else localStorage.removeItem(this.SESSION_KEY);
      } else {
        sessionStorage.removeItem(this.SESSION_KEY);
        localStorage.removeItem(this.SESSION_KEY);
      }
    } catch (e) {}
  },

  clearAuth() {
    this.saveToken('');
    this.saveSession(null);
  }
};
