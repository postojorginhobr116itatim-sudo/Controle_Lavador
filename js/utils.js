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

  detectPlateType(c) {
    if (/^[A-Z]{3}\d[A-Z]\d{2}$/.test(c)) return 'Mercosul';
    if (/^[A-Z]{3}\d{4}$/.test(c)) return 'Antigo';
    return '';
  },

  parseBRL(str) {
    const clean = String(str || '').replace(/[^\d.,]/g, '').replace(/\./g, '').replace(',', '.');
    const n = parseFloat(clean);
    return isNaN(n) || n < 0 ? 0 : n;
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

  parseServiceBreakdown(rec) {
    const obs = String(rec.obs || '');
    const lavM = obs.match(/Lav:\s*R\$\s*([\d.,]+)/i);
    const lubM = obs.match(/Lub:\s*R\$\s*([\d.,]+)/i);
    const vLav = lavM ? this.parseBRL(lavM[1]) : 0;
    const vLub = lubM ? this.parseBRL(lubM[1]) : 0;
    const cleanObs = obs
      .replace(/Lav:\s*R\$\s*[\d.,]+\s*\|\s*Lub:\s*R\$\s*[\d.,]+(\s*—\s*)?/i, '')
      .trim();
    return { vLav, vLub, cleanObs };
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
        if (vLav > 0 || vLub > 0) {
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

  PAYMENT_METHODS: ['Pix', 'Débito', 'Crédito', 'Espécie'],

  DEFAULT_RECEIPT_CONFIG: {
    nomePosto: 'POSTOS JORGINHO',
    cnpj: '',
    endereco: 'Itatim - BA',
    telefone: '',
    titulo: 'COMPROVANTE NÃO FISCAL',
    rodape: 'Obrigado pela preferência! Guarde este comprovante para Vale Banho.',
    largura: '80mm'
  },

  loadReceiptConfig(cadastros) {
    const item = (cadastros || []).find(c => c.tipo === 'CONFIG_CUPOM');
    if (item && item.pin) {
      try {
        const parsed = JSON.parse(item.pin);
        return Object.assign({}, this.DEFAULT_RECEIPT_CONFIG, parsed);
      } catch (e) {}
    }
    try {
      const raw = localStorage.getItem('controle_lavacoes_cupom_v1');
      if (raw) return Object.assign({}, this.DEFAULT_RECEIPT_CONFIG, JSON.parse(raw));
    } catch (e) {}
    return Object.assign({}, this.DEFAULT_RECEIPT_CONFIG);
  },

  saveLocalReceiptConfig(cfg) {
    try { localStorage.setItem('controle_lavacoes_cupom_v1', JSON.stringify(cfg)); } catch (e) {}
  },

  buildReceiptHtml(rec, cfg) {
    const c = Object.assign({}, this.DEFAULT_RECEIPT_CONFIG, cfg || {});
    const plate = this.formatPlateDisplay(rec.plate);
    const val = Number(rec.valor) || 0;
    const svc = String(rec.servico || 'LAVACAO').toUpperCase();
    const { vLav, vLub, cleanObs } = this.parseServiceBreakdown(rec);
    const dtStr = this.formatDateTimeBR(rec.paidAt || rec.date);
    const wCls = c.largura === '58mm' ? 'w-58mm' : 'w-80mm';

    let itemsHtml = '';
    if (svc === 'AMBOS' && (vLav > 0 || vLub > 0)) {
      itemsHtml =
        `<div style="display:flex;justify-content:space-between;"><span>LAVAÇÃO</span><span>${this.formatBRL(vLav)}</span></div>` +
        `<div style="display:flex;justify-content:space-between;"><span>LUBRIFICAÇÃO</span><span>${this.formatBRL(vLub)}</span></div>`;
    } else if (svc === 'AMBOS') {
      itemsHtml = `<div style="display:flex;justify-content:space-between;"><span>LAVAÇÃO + LUB.</span><span>${this.formatBRL(val)}</span></div>`;
    } else if (svc === 'LUBRIFICACAO') {
      itemsHtml = `<div style="display:flex;justify-content:space-between;"><span>LUBRIFICAÇÃO</span><span>${this.formatBRL(val)}</span></div>`;
    } else {
      itemsHtml = `<div style="display:flex;justify-content:space-between;"><span>LAVAÇÃO</span><span>${this.formatBRL(val)}</span></div>`;
    }

    return `
      <div class="receipt-paper ${wCls}">
        <div style="text-align:center;">
          <div style="font-weight:bold;font-size:1.15em;">${this.escapeHtml(c.nomePosto)}</div>
          ${c.cnpj ? `<div>CNPJ: ${this.escapeHtml(c.cnpj)}</div>` : ''}
          ${c.endereco ? `<div>${this.escapeHtml(c.endereco)}</div>` : ''}
          ${c.telefone ? `<div>Tel: ${this.escapeHtml(c.telefone)}</div>` : ''}
        </div>
        <div class="receipt-sep"></div>
        <div style="text-align:center;font-weight:bold;">${this.escapeHtml(c.titulo)}</div>
        <div class="receipt-sep"></div>
        <div><strong>Data:</strong> ${this.escapeHtml(dtStr)}</div>
        <div><strong>Placa:</strong> ${this.escapeHtml(plate)}</div>
        ${rec.pagoPor ? `<div><strong>Operador:</strong> ${this.escapeHtml(rec.pagoPor)}</div>` : ''}
        ${rec.responsavel ? `<div><strong>Chefe Resp.:</strong> ${this.escapeHtml(rec.responsavel)}</div>` : ''}
        ${rec.lubrificador ? `<div><strong>Lubrificador:</strong> ${this.escapeHtml(rec.lubrificador)}</div>` : ''}
        <div class="receipt-sep"></div>
        <div style="font-weight:bold;margin-bottom:4px;">SERVIÇOS</div>
        ${itemsHtml}
        ${cleanObs ? `<div style="margin-top:4px;font-size:0.9em;">Obs: ${this.escapeHtml(cleanObs)}</div>` : ''}
        <div class="receipt-sep"></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;font-size:1.1em;">
          <span>TOTAL</span><span>${this.formatBRL(val)}</span>
        </div>
        <div style="margin-top:4px;"><strong>Pagamento:</strong> ${this.escapeHtml(rec.formaPgto || 'Não informado')}</div>
        <div class="receipt-sep"></div>
        <div style="text-align:center;font-size:0.9em;white-space:pre-line;">${this.escapeHtml(c.rodape)}</div>
      </div>`;
  },

  printReceipt(rec, cfg) {
    let pc = document.getElementById('print-container');
    if (!pc) {
      pc = document.createElement('div');
      pc.id = 'print-container';
      document.body.appendChild(pc);
    }
    pc.innerHTML = this.buildReceiptHtml(rec, cfg);
    setTimeout(() => window.print(), 80);
  },

  getPriceSuggestions(cadastros, tipo) {
    const list = (cadastros || []).filter(c => c.tipo === tipo).map(c => ({
      id: c.id,
      nome: c.nome,
      valor: this.parseBRL(c.pin)
    })).filter(p => p.valor > 0);
    return list;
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
    this._toastTimer = setTimeout(() => toast.classList.add('hidden'), 3200);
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
  },

  registerSW() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
};
