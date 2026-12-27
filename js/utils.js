window.CL_UTILS = {
  QUEUE_STATUSES: ['AGUARDANDO_LAVAGEM', 'LAVANDO', 'AGUARDANDO_PAGAMENTO'],

  isActiveInQueue(status) {
    return this.QUEUE_STATUSES.includes(String(status || '').toUpperCase());
  },

  normalizeStatus(raw) {
    const st = String(raw || '').trim().toUpperCase();
    if (st === 'AGUARDANDO_LAVAGEM' || st === 'LAVANDO' || st === 'AGUARDANDO_PAGAMENTO' || st === 'PAGO') {
      return st;
    }
    return 'PAGO';
  },

  getStatusLabel(status) {
    const st = this.normalizeStatus(status);
    if (st === 'AGUARDANDO_LAVAGEM') return 'Na fila';
    if (st === 'LAVANDO') return 'Lavando';
    if (st === 'AGUARDANDO_PAGAMENTO') return 'Aguard. Pgto';
    return 'Pago';
  },

  getStatusBadgeHtml(status) {
    const st = this.normalizeStatus(status);
    if (st === 'AGUARDANDO_LAVAGEM') return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">Na fila</span>';
    if (st === 'LAVANDO') return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">Lavando</span>';
    if (st === 'AGUARDANDO_PAGAMENTO') return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Aguard. Pgto</span>';
    return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Pago</span>';
  },

  getNextQueueAction(status) {
    const st = this.normalizeStatus(status);
    if (st === 'AGUARDANDO_LAVAGEM') return { next: 'LAVANDO', label: 'Iniciar', cls: 'bg-sky-600 hover:bg-sky-700' };
    if (st === 'LAVANDO') return { next: 'AGUARDANDO_PAGAMENTO', label: 'Finalizar', cls: 'bg-amber-600 hover:bg-amber-700' };
    return null;
  },

  formatMoneyInput(val) {
    const n = Number(val) || 0;
    return n.toFixed(2).replace('.', ',');
  },

  normalizePlate(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  },

  formatPlateDisplay(raw) {
    const c = this.normalizePlate(raw);
    return /^[A-Z]{3}\d{4}$/.test(c) ? c.slice(0, 3) + '-' + c.slice(3) : c;
  },

  matchesSearch(rec, rawQuery) {
    const q = String(rawQuery || '').trim().toUpperCase();
    if (!q) return true;
    const qPlate = this.normalizePlate(q);
    if (qPlate && String(rec.plate || '').includes(qPlate)) return true;
    return (rec.responsavel || '').toUpperCase().includes(q)
      || (rec.pagoPor || '').toUpperCase().includes(q)
      || (rec.lubrificador || '').toUpperCase().includes(q)
      || (rec.obs || '').toUpperCase().includes(q);
  },

  toLocalDateInputValue(date) {
    const d = date instanceof Date ? date : new Date(date);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  },

  matchesDateRange(iso, fromYmd, toYmd) {
    if (!fromYmd && !toYmd) return true;
    if (!iso) return false;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return false;
    const ts = d.getTime();
    if (fromYmd) {
      const [y, m, day] = fromYmd.split('-').map(Number);
      const start = new Date(y, m - 1, day, 0, 0, 0, 0).getTime();
      if (ts < start) return false;
    }
    if (toYmd) {
      const [y, m, day] = toYmd.split('-').map(Number);
      const end = new Date(y, m - 1, day, 23, 59, 59, 999).getTime();
      if (ts > end) return false;
    }
    return true;
  },

  detectPlateType(c) {
    if (/^[A-Z]{3}\d[A-Z]\d{2}$/.test(c)) return 'Mercosul';
    if (/^[A-Z]{3}\d{4}$/.test(c)) return 'Antigo';
    return '';
  },

  /**
   * Aceita tanto formato brasileiro ("1.250,50", "150,50") quanto teclado decimal com ponto ("150.50", "150.5").
   */
  parseBRL(str) {
    let clean = String(str || '').replace(/[^\d.,]/g, '');
    if (!clean) return 0;

    const hasComma = clean.includes(',');
    const hasDot = clean.includes('.');

    if (hasComma && hasDot) {
      // Último separador encontrado é o decimal (ex: "1.250,50" -> ',', "1,250.50" -> '.')
      if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
        clean = clean.replace(/\./g, '').replace(',', '.');
      } else {
        clean = clean.replace(/,/g, '');
      }
    } else if (hasComma) {
      const parts = clean.split(',');
      clean = parts.length > 2
        ? parts.slice(0, -1).join('') + '.' + parts[parts.length - 1]
        : clean.replace(',', '.');
    } else if (hasDot) {
      const parts = clean.split('.');
      // Um único ponto com 1 ou 2 dígitos após ele (ex: "150.5" ou "150.50") -> decimal
      if (parts.length === 2 && parts[1].length >= 1 && parts[1].length <= 2) {
        clean = parts[0] + '.' + parts[1];
      } else {
        // Ex: "1.500" ou "1.500.000" -> separador de milhar
        clean = clean.replace(/\./g, '');
      }
    }

    const n = parseFloat(clean);
    return isNaN(n) || n < 0 ? 0 : Math.round(n * 100) / 100;
  },

  formatBRL(val) {
    return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  },

  startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  },

  getDaysElapsed(iso) {
    return Math.floor((this.startOfDay(new Date()).getTime() - this.startOfDay(new Date(iso)).getTime()) / CL_CONFIG.MS_PER_DAY);
  },

  isEligible(rec, validityDays) {
    if (!rec || rec.status !== 'PAGO') return false;
    const days = this.getDaysElapsed(rec.paidAt || rec.date);
    return days >= 0 && days <= validityDays;
  },

  formatDateTimeBR(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  },

  formatDateBR(d) {
    return d.toLocaleDateString('pt-BR');
  },

  formatElapsedLabel(days) {
    if (days < 0) return 'Data futura';
    if (days === 0) return 'Hoje';
    if (days === 1) return 'Há 1 dia';
    return `Há ${days} dias`;
  },

  toLocalDatetimeInputValue(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  },

  escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  getServiceLabel(code) {
    const c = String(code || '').toUpperCase();
    if (c === 'LUBRIFICACAO') return 'Lubrificação';
    if (c === 'AMBOS') return 'Lavação + Lub.';
    return 'Lavação';
  },

  getServiceBadgeHtml(code) {
    const c = String(code || '').toUpperCase();
    if (c === 'LUBRIFICACAO') return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">Lubrificação</span>';
    if (c === 'AMBOS') return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">Lavação + Lub.</span>';
    return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Lavação</span>';
  },

  /**
   * Remove tags internas de auditoria ("Turno: A -> B", "Edit: Fulano") para uso em NF e edição limpa.
   */
  stripAuditTags(obs) {
    return String(obs || '')
      .split('|')
      .map(p => p.trim())
      .filter(p => p && !/^Turno:\s*/i.test(p) && !/^Edit:\s*/i.test(p))
      .join(' | ')
      .trim();
  },

  /**
   * Extrai apenas as tags internas de auditoria para preservá-las ao editar.
   */
  extractAuditTags(obs) {
    return String(obs || '')
      .split('|')
      .map(p => p.trim())
      .filter(p => /^Turno:\s*/i.test(p) || /^Edit:\s*/i.test(p));
  },

  parseServiceBreakdown(rec) {
    const obs = String(rec.obs || '');
    const lavM = obs.match(/Lav:\s*R\$\s*([\d.,]+)/i);
    const lubM = obs.match(/Lub:\s*R\$\s*([\d.,]+)/i);
    const vLav = lavM ? this.parseBRL(lavM[1]) : 0;
    const vLub = lubM ? this.parseBRL(lubM[1]) : 0;
    const withoutBreakdown = obs
      .replace(/Lav:\s*R\$\s*[\d.,]+\s*\|\s*Lub:\s*R\$\s*[\d.,]+(\s*—\s*)?/i, '')
      .trim();
    const cleanObs = this.stripAuditTags(withoutBreakdown);
    return { vLav, vLub, cleanObs };
  },

  buildObsWithBreakdown(service, vLav, vLub, userObs, auditTags = []) {
    const cleanUser = this.stripAuditTags(
      String(userObs || '').replace(/Lav:\s*R\$\s*[\d.,]+\s*\|\s*Lub:\s*R\$\s*[\d.,]+(\s*—\s*)?/i, '').trim()
    );
    let main = cleanUser;
    if (String(service || '').toUpperCase() === 'AMBOS' && (vLav > 0 || vLub > 0)) {
      const breakdown = `Lav: ${this.formatBRL(vLav)} | Lub: ${this.formatBRL(vLub)}`;
      main = cleanUser ? `${breakdown} — ${cleanUser}` : breakdown;
    }
    const tags = Array.isArray(auditTags) ? auditTags.filter(Boolean) : [];
    if (!tags.length) return main;
    return main ? `${main} | ${tags.join(' | ')}` : tags.join(' | ');
  },

  buildInvoiceText(recs, oneLine = false) {
    const list = Array.isArray(recs) ? recs : [recs];
    if (!list.length) return '';
    let total = 0;
    const lines = [];
    const oneLineParts = [];

    list.forEach(r => {
      const plate = this.formatPlateDisplay(r.plate);
      const val = Number(r.valor) || 0;
      total += val;
      const dtObj = new Date(r.paidAt || r.date);
      const dt = isNaN(dtObj.getTime()) ? '' : dtObj.toLocaleDateString('pt-BR');
      const svc = String(r.servico || 'LAVACAO').toUpperCase();
      const { vLav, vLub, cleanObs } = this.parseServiceBreakdown(r);

      if (svc === 'AMBOS') {
        // Só usa breakdown detalhado se bater com o valor total (evita divergência em dados legados)
        const breakdownMatches = (vLav > 0 || vLub > 0) && Math.abs((vLav + vLub) - val) < 0.02;
        if (breakdownMatches) {
          lines.push(`- Lavação (placa ${plate}${dt ? ' - ' + dt : ''}): ${this.formatBRL(vLav)}`);
          lines.push(`- Lubrificação (placa ${plate}${dt ? ' - ' + dt : ''}): ${this.formatBRL(vLub)}`);
          oneLineParts.push(`Lavação ${this.formatBRL(vLav)} + Lubrificação ${this.formatBRL(vLub)} (placa ${plate})`);
        } else {
          lines.push(`- Lavação e Lubrificação (placa ${plate}${dt ? ' - ' + dt : ''}): ${this.formatBRL(val)}`);
          oneLineParts.push(`Lavação e Lubrificação (placa ${plate}): ${this.formatBRL(val)}`);
        }
      } else if (svc === 'LUBRIFICACAO') {
        lines.push(`- Lubrificação (placa ${plate}${dt ? ' - ' + dt : ''}): ${this.formatBRL(val)}`);
        oneLineParts.push(`Lubrificação (placa ${plate}): ${this.formatBRL(val)}`);
      } else {
        lines.push(`- Lavação (placa ${plate}${dt ? ' - ' + dt : ''}): ${this.formatBRL(val)}`);
        oneLineParts.push(`Lavação (placa ${plate}): ${this.formatBRL(val)}`);
      }
      if (cleanObs) {
        lines.push(`  Obs: ${cleanObs}`);
      }
    });

    if (oneLine) {
      return `Prestação de serviço: ${oneLineParts.join('; ')}. Valor total: ${this.formatBRL(total)}.`;
    }
    return `DESCRIÇÃO DOS SERVIÇOS:\n${lines.join('\n')}\n\nVALOR TOTAL: ${this.formatBRL(total)}`;
  },

  getPriceSuggestions(cadastros, tipo) {
    return (cadastros || []).filter(c => c.tipo === tipo).map(c => ({
      id: c.id,
      nome: c.nome,
      valor: this.parseBRL(c.pin)
    })).filter(p => p.valor > 0);
  },

  parseYouTubeEmbed(rawUrl) {
    const str = String(rawUrl || '').trim();
    if (!str) return null;
    try {
      const u = new URL(str.startsWith('http') ? str : ('https://' + str));
      const host = u.hostname.replace(/^www\./, '').toLowerCase();
      let id = '';
      let isShorts = false;
      if (host === 'youtu.be') {
        id = u.pathname.replace(/^\//, '').split('/')[0];
      } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
        if (u.pathname === '/watch') {
          id = u.searchParams.get('v') || '';
        } else if (u.pathname.startsWith('/shorts/')) {
          id = u.pathname.split('/')[2] || '';
          isShorts = true;
        } else if (u.pathname.startsWith('/embed/')) {
          id = u.pathname.split('/')[2] || '';
        } else if (u.pathname.startsWith('/live/')) {
          id = u.pathname.split('/')[2] || '';
        }
      }
      if (!/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
      return {
        id,
        isShorts,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`,
        watchUrl: isShorts ? `https://youtube.com/shorts/${id}` : `https://youtu.be/${id}`
      };
    } catch (e) {
      return null;
    }
  },

  debounce(fn, delayMs = 150) {
    let timer = null;
    return function(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delayMs);
    };
  },

  _toastTimer: null,
  showToast(msg, type = 'dark') {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 hidden pointer-events-none max-w-[92vw]';
      toast.innerHTML = '<div id="toast-inner" class="px-4 py-2.5 rounded-xl text-white text-sm font-medium shadow-lg"><span id="toast-text"></span></div>';
      document.body.appendChild(toast);
    }
    const inner = document.getElementById('toast-inner');
    document.getElementById('toast-text').textContent = msg;
    inner.className = 'px-4 py-2.5 rounded-xl text-white text-sm font-medium shadow-lg ' +
      (type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-rose-600' : type === 'amber' ? 'bg-amber-600' : 'bg-slate-900');
    toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => toast.classList.add('hidden'), 3600);
  },

  downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 500);
  },

  copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return Promise.resolve();
  },

  registerSW() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
};
