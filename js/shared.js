window.CL_UI = {
  _escHandlers: [],

  bindModalDismiss(modalId, closeFn) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.addEventListener('click', e => {
      if (e.target === modal) closeFn();
    });
    this._escHandlers.push(() => {
      if (!modal.classList.contains('hidden')) closeFn();
    });
    if (!this._escBound) {
      this._escBound = true;
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          this._escHandlers.forEach(fn => fn());
        }
      });
    }
  },

  initConfirmModal(defaultOkClass = 'bg-emerald-600 hover:bg-emerald-700') {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-msg');
    const cancelBtn = document.getElementById('confirm-cancel');
    const okBtn = document.getElementById('confirm-ok');
    let pendingAction = null;

    const close = () => {
      modal.classList.add('hidden');
      pendingAction = null;
    };

    cancelBtn.onclick = close;
    this.bindModalDismiss('confirm-modal', close);

    okBtn.onclick = async () => {
      const fn = pendingAction;
      if (!fn) { close(); return; }
      okBtn.disabled = true;
      close();
      try {
        await fn();
      } finally {
        okBtn.disabled = false;
      }
    };

    return function askConfirm(title, msg, onOk, okColor = defaultOkClass) {
      titleEl.textContent = title;
      msgEl.textContent = msg;
      okBtn.className = `px-4 py-2 rounded-xl ${okColor} text-sm font-bold text-white disabled:opacity-50`;
      pendingAction = onOk;
      modal.classList.remove('hidden');
    };
  },

  initPinModal({ getUrl, successMsg = 'Senha alterada com sucesso!' }) {
    const modal = document.getElementById('pin-modal');
    const form = document.getElementById('pin-form');
    const errEl = document.getElementById('pin-error');
    const openBtn = document.getElementById('btn-change-pin');
    const closeBtn = document.getElementById('pin-close');
    const cancelBtn = document.getElementById('pin-cancel');
    const saveBtn = document.getElementById('pin-save-btn');
    if (!modal || !form) return;

    const close = () => {
      modal.classList.add('hidden');
      form.reset();
      errEl.classList.add('hidden');
    };

    if (openBtn) {
      openBtn.onclick = () => {
        modal.classList.remove('hidden');
        const oldInp = document.getElementById('pin-old');
        if (oldInp) oldInp.focus();
        if (window.lucide) lucide.createIcons();
      };
    }
    if (closeBtn) closeBtn.onclick = close;
    if (cancelBtn) cancelBtn.onclick = close;
    this.bindModalDismiss('pin-modal', close);

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const oldPin = document.getElementById('pin-old').value.trim();
      const newPin = document.getElementById('pin-new').value.trim();
      const confPin = document.getElementById('pin-confirm').value.trim();
      errEl.classList.add('hidden');
      if (newPin.length < 4) {
        errEl.textContent = 'A nova senha deve ter pelo menos 4 dígitos.';
        errEl.classList.remove('hidden');
        return;
      }
      if (newPin !== confPin) {
        errEl.textContent = 'As senhas novas não coincidem.';
        errEl.classList.remove('hidden');
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Salvando...';
      try {
        await CL_API.changeMyPin(getUrl(), oldPin, newPin);
        close();
        CL_UTILS.showToast(successMsg, 'success');
      } catch (err) {
        errEl.textContent = err.message || 'Erro ao alterar senha.';
        errEl.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Salvar senha';
      }
    });
  },

  initNotaFiscal({ getRecords }) {
    const selected = new Set();
    const listEl = document.getElementById('nf-list');
    const searchEl = document.getElementById('nf-search');
    const outEl = document.getElementById('nf-output');
    const cntEl = document.getElementById('nf-sel-count');
    const clearBtn = document.getElementById('nf-clear-sel');
    const copyFullBtn = document.getElementById('nf-copy-full');
    const copyLineBtn = document.getElementById('nf-copy-line');

    function getSelectedRecords() {
      return getRecords()
        .filter(r => selected.has(String(r.id)))
        .sort((a, b) => new Date(a.paidAt || a.date) - new Date(b.paidAt || b.date));
    }

    function updateOutput() {
      if (!outEl || !cntEl) return;
      const sel = getSelectedRecords();
      cntEl.textContent = sel.length;
      outEl.value = sel.length ? CL_UTILS.buildInvoiceText(sel, false) : '';
    }

    function render() {
      if (!listEl || !searchEl) return;
      const q = searchEl.value.trim();
      const sorted = getRecords()
        .slice()
        .sort((a, b) => new Date(b.paidAt || b.date) - new Date(a.paidAt || a.date))
        .filter(r => CL_UTILS.matchesSearch(r, q));

      if (!sorted.length) {
        listEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Nenhum serviço encontrado.</div>';
        updateOutput();
        return;
      }

      listEl.innerHTML = sorted.slice(0, 120).map(r => {
        const checked = selected.has(String(r.id));
        const { cleanObs } = CL_UTILS.parseServiceBreakdown(r);
        return `
          <label class="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 ${checked ? 'bg-emerald-50/70' : ''}">
            <div class="flex items-center gap-3 min-w-0">
              <input type="checkbox" data-nf-id="${CL_UTILS.escapeHtml(r.id)}" ${checked ? 'checked' : ''} class="nf-chk w-4 h-4 accent-emerald-600 shrink-0">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-plate font-bold text-xs px-2 py-0.5 mercosul-badge">${CL_UTILS.escapeHtml(CL_UTILS.formatPlateDisplay(r.plate))}</span>
                  ${CL_UTILS.getServiceBadgeHtml(r.servico)}
                  ${CL_UTILS.getStatusBadgeHtml(r.status)}
                </div>
                <p class="text-[11px] text-slate-500 mt-0.5 truncate">${CL_UTILS.formatDateTimeBR(r.paidAt || r.date)}${cleanObs ? ' · ' + CL_UTILS.escapeHtml(cleanObs) : ''}</p>
              </div>
            </div>
            <span class="text-xs font-extrabold text-slate-900 shrink-0">${CL_UTILS.formatBRL(r.valor)}</span>
          </label>`;
      }).join('');

      listEl.querySelectorAll('.nf-chk').forEach(chk => {
        chk.onchange = () => {
          if (chk.checked) selected.add(String(chk.dataset.nfId));
          else selected.delete(String(chk.dataset.nfId));
          render();
        };
      });
      updateOutput();
    }

    if (searchEl) searchEl.addEventListener('input', CL_UTILS.debounce(render, 120));
    if (clearBtn) clearBtn.onclick = () => { selected.clear(); render(); };
    if (copyFullBtn) {
      copyFullBtn.onclick = async () => {
        const sel = getSelectedRecords();
        if (!sel.length) { CL_UTILS.showToast('Selecione pelo menos um serviço.', 'amber'); return; }
        await CL_UTILS.copyText(CL_UTILS.buildInvoiceText(sel, false));
        CL_UTILS.showToast('Descrição copiada!', 'success');
      };
    }
    if (copyLineBtn) {
      copyLineBtn.onclick = async () => {
        const sel = getSelectedRecords();
        if (!sel.length) { CL_UTILS.showToast('Selecione pelo menos um serviço.', 'amber'); return; }
        await CL_UTILS.copyText(CL_UTILS.buildInvoiceText(sel, true));
        CL_UTILS.showToast('Resumo em 1 linha copiado!', 'success');
      };
    }

    return { render };
  },

  initValeLookup({ getRecords, getValidityDays, large = false }) {
    const input = document.getElementById('lookup-plate');
    const btn = document.getElementById('lookup-btn');
    const resEl = document.getElementById('lookup-result');
    if (!input || !btn || !resEl) return;

    const maxW = large ? ' max-w-xl' : '';
    const borderW = large ? 'border-2' : 'border';
    const titleSize = large ? 'text-base' : 'text-sm';
    const pad = large ? 'p-4' : 'p-3.5';

    function checkVale() {
      const plate = CL_UTILS.normalizePlate(input.value);
      const validityDays = getValidityDays();
      if (plate.length < 7) {
        resEl.className = `p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold${maxW}`;
        resEl.textContent = 'Digite uma placa completa para consultar.';
        resEl.classList.remove('hidden');
        return;
      }
      const matches = getRecords().filter(r => r.plate === plate);
      const lastPaid = matches
        .filter(r => r.status === 'PAGO')
        .sort((a, b) => new Date(b.paidAt || b.date) - new Date(a.paidAt || a.date))[0];
      const pending = matches.find(r => CL_UTILS.isActiveInQueue(r.status));

      if (lastPaid && CL_UTILS.isEligible(lastPaid, validityDays)) {
        const days = CL_UTILS.getDaysElapsed(lastPaid.paidAt || lastPaid.date);
        resEl.className = `${pad} rounded-xl bg-emerald-50 ${borderW} border-emerald-300 text-emerald-900 space-y-1${maxW}`;
        resEl.innerHTML = `<p class="${titleSize} font-extrabold">VALE BANHO LIBERADO</p><p class="text-xs">Último pagamento: <strong>${CL_UTILS.formatDateTimeBR(lastPaid.paidAt || lastPaid.date)}</strong> (${CL_UTILS.formatElapsedLabel(days)}).</p>`;
      } else if (pending) {
        resEl.className = `${pad} rounded-xl bg-amber-50 ${borderW} border-amber-300 text-amber-900 space-y-1${maxW}`;
        resEl.innerHTML = `<p class="${titleSize} font-extrabold">EM ANDAMENTO (${CL_UTILS.getStatusLabel(pending.status).toUpperCase()})</p><p class="text-xs">Esta placa está na fila (${CL_UTILS.getServiceLabel(pending.servico)}). O vale é liberado após a confirmação do pagamento.</p>`;
      } else if (lastPaid) {
        const days = CL_UTILS.getDaysElapsed(lastPaid.paidAt || lastPaid.date);
        resEl.className = `${pad} rounded-xl bg-rose-50 ${borderW} border-rose-300 text-rose-900 space-y-1${maxW}`;
        resEl.innerHTML = `<p class="${titleSize} font-extrabold">VALE BANHO EXPIRADO</p><p class="text-xs">Último pagamento há ${days} dias (prazo máximo: ${validityDays} dias).</p>`;
      } else {
        resEl.className = `${pad} rounded-xl bg-slate-100 border border-slate-200 text-slate-700 space-y-1${maxW}`;
        resEl.innerHTML = `<p class="${titleSize} font-bold">Placa não encontrada</p><p class="text-xs">Nenhum serviço pago registrado para ${CL_UTILS.escapeHtml(CL_UTILS.formatPlateDisplay(plate))}.</p>`;
      }
      resEl.classList.remove('hidden');
    }

    btn.onclick = checkVale;
    input.addEventListener('keydown', e => { if (e.key === 'Enter') checkVale(); });
  },

  initEditModal({ isAdmin, getUrl, getCadastros, onSaved }) {
    const modal = document.getElementById('edit-modal');
    const form = document.getElementById('edit-form');
    if (!modal || !form) return { open() {} };

    const svcSel = document.getElementById('edit-servico');
    const singleWrap = document.getElementById('edit-valor-single-wrap');
    const dualWrap = document.getElementById('edit-valor-dual-wrap');
    const valInp = document.getElementById('edit-valor');
    const valLavInp = document.getElementById('edit-valor-lav');
    const valLubInp = document.getElementById('edit-valor-lub');
    const valTotalEl = document.getElementById('edit-valor-total');
    let currentAuditTags = [];

    function updateEditDualTotal() {
      if (!valLavInp || !valLubInp || !valTotalEl) return;
      const sum = CL_UTILS.parseBRL(valLavInp.value) + CL_UTILS.parseBRL(valLubInp.value);
      valTotalEl.textContent = CL_UTILS.formatBRL(sum);
    }

    function syncEditServiceUI() {
      const isBoth = svcSel.value === 'AMBOS';
      if (singleWrap) singleWrap.classList.toggle('hidden', isBoth);
      if (dualWrap) dualWrap.classList.toggle('hidden', !isBoth);
      if (valInp) valInp.required = !isBoth;
      if (isBoth) updateEditDualTotal();
    }

    if (svcSel) svcSel.addEventListener('change', syncEditServiceUI);
    if (valLavInp) valLavInp.addEventListener('input', updateEditDualTotal);
    if (valLubInp) valLubInp.addEventListener('input', updateEditDualTotal);

    const close = () => modal.classList.add('hidden');
    const closeBtn = document.getElementById('edit-close');
    const cancelBtn = document.getElementById('edit-cancel');
    if (closeBtn) closeBtn.onclick = close;
    if (cancelBtn) cancelBtn.onclick = close;
    this.bindModalDismiss('edit-modal', close);

    function open(rec) {
      const cadastros = getCadastros();
      const { vLav, vLub, cleanObs } = CL_UTILS.parseServiceBreakdown(rec);
      currentAuditTags = CL_UTILS.extractAuditTags(rec.obs);

      document.getElementById('edit-id').value = rec.id;
      document.getElementById('edit-plate').value = rec.plate;
      document.getElementById('edit-status').value = CL_UTILS.normalizeStatus(rec.status);
      svcSel.value = rec.servico || 'LAVACAO';
      valInp.value = CL_UTILS.formatMoneyInput(rec.valor);

      if (valLavInp && valLubInp) {
        if (vLav > 0 || vLub > 0) {
          valLavInp.value = CL_UTILS.formatMoneyInput(vLav);
          valLubInp.value = CL_UTILS.formatMoneyInput(vLub);
        } else {
          valLavInp.value = CL_UTILS.formatMoneyInput(rec.valor);
          valLubInp.value = '0,00';
        }
      }

      document.getElementById('edit-obs').value = cleanObs;

      const respSel = document.getElementById('edit-resp');
      const chefesList = cadastros.filter(c => c.tipo === 'CHEFE');
      respSel.innerHTML = '<option value="">— Sem chefe —</option>' +
        chefesList.map(c => `<option value="${CL_UTILS.escapeHtml(c.nome)}">${CL_UTILS.escapeHtml(c.nome)}</option>`).join('');
      if (rec.responsavel && !chefesList.some(c => c.nome === rec.responsavel)) {
        respSel.innerHTML += `<option value="${CL_UTILS.escapeHtml(rec.responsavel)}">${CL_UTILS.escapeHtml(rec.responsavel)} (atual)</option>`;
      }
      respSel.value = rec.responsavel || '';

      const pagoPorEl = document.getElementById('edit-pagopor');
      if (pagoPorEl) pagoPorEl.value = rec.pagoPor || '';

      const lubSel = document.getElementById('edit-lub');
      const lubsList = cadastros.filter(c => c.tipo === 'LUBRIFICADOR');
      lubSel.innerHTML = '<option value="">— Nenhum —</option>' +
        lubsList.map(l => `<option value="${CL_UTILS.escapeHtml(l.nome)}">${CL_UTILS.escapeHtml(l.nome)}</option>`).join('');
      if (rec.lubrificador && !lubsList.some(l => l.nome === rec.lubrificador)) {
        lubSel.innerHTML += `<option value="${CL_UTILS.escapeHtml(rec.lubrificador)}">${CL_UTILS.escapeHtml(rec.lubrificador)}</option>`;
      }
      lubSel.value = rec.lubrificador || '';

      syncEditServiceUI();
      modal.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const id = document.getElementById('edit-id').value;
      const plate = CL_UTILS.normalizePlate(document.getElementById('edit-plate').value);
      const minLen = isAdmin ? 5 : 7;
      if (plate.length < minLen) {
        CL_UTILS.showToast('Digite uma placa válida.', 'error');
        return;
      }

      const servico = svcSel.value;
      let valor = 0;
      let vLav = 0;
      let vLub = 0;
      if (servico === 'AMBOS' && valLavInp && valLubInp) {
        vLav = CL_UTILS.parseBRL(valLavInp.value);
        vLub = CL_UTILS.parseBRL(valLubInp.value);
        valor = Math.round((vLav + vLub) * 100) / 100;
      } else {
        valor = CL_UTILS.parseBRL(valInp.value);
      }

      if (valor <= 0) {
        CL_UTILS.showToast('Informe um valor válido.', 'error');
        return;
      }

      const userObs = document.getElementById('edit-obs').value.trim();
      const finalObs = CL_UTILS.buildObsWithBreakdown(servico, vLav, vLub, userObs, currentAuditTags);
      const payload = {
        id,
        plate,
        valor,
        servico,
        status: document.getElementById('edit-status').value,
        responsavel: document.getElementById('edit-resp').value.trim(),
        lubrificador: document.getElementById('edit-lub').value,
        obs: finalObs
      };
      const pagoPorEl = document.getElementById('edit-pagopor');
      if (isAdmin && pagoPorEl) {
        payload.pagoPor = pagoPorEl.value.trim();
      }

      const btn = document.getElementById('edit-save-btn');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const res = await CL_API.editRecord(getUrl(), payload);
        close();
        CL_UTILS.showToast(
          res && res.queued ? 'Edição salva offline (pendente sincronizar).' : 'Lançamento atualizado!',
          res && res.queued ? 'amber' : 'success'
        );
        if (onSaved) await onSaved();
      } catch (err) {
        CL_UTILS.showToast('Erro ao editar: ' + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar alterações';
      }
    });

    return { open };
  },

  initNewServiceForm({ mode, getCfg, getRecords, getCadastros, getUser, onCreated }) {
    const CAIXA_CHEFE_KEY = 'controle_lavacoes_caixa_chefe_v6';
    const accentHover = mode === 'caixa' ? 'hover:bg-sky-100 hover:text-sky-900' : 'hover:bg-emerald-100 hover:text-emerald-900';
    let service = 'LAVACAO';

    const form = document.getElementById('new-form');
    const plateInp = document.getElementById('new-plate');
    const plateHint = document.getElementById('new-plate-hint');
    const dupWarn = document.getElementById('dup-plate-warning');
    const submitBtn = document.getElementById('new-submit-btn');
    const valLavInp = document.getElementById('new-valor-lav');
    const valLubInp = document.getElementById('new-valor-lub');
    const valTotalEl = document.getElementById('new-valor-total');

    function updateDualTotal() {
      const vLav = CL_UTILS.parseBRL(valLavInp.value);
      const vLub = CL_UTILS.parseBRL(valLubInp.value);
      valTotalEl.textContent = CL_UTILS.formatBRL(vLav + vLub);
    }

    function renderPricePresets() {
      const cadastros = getCadastros();
      const lavPrices = CL_UTILS.getPriceSuggestions(cadastros, 'PRECO_LAV');
      const lubPrices = CL_UTILS.getPriceSuggestions(cadastros, 'PRECO_LUB');

      const buildChips = (list, targetInputId) => list.map(p =>
        `<button type="button" data-target="${targetInputId}" data-val="${CL_UTILS.formatMoneyInput(p.valor)}"
          class="preset-chip px-2.5 py-1 rounded-lg bg-slate-100 ${accentHover} border border-slate-200 text-[11px] font-bold text-slate-700 transition">
          ${CL_UTILS.escapeHtml(p.nome)} · ${CL_UTILS.formatBRL(p.valor)}
        </button>`
      ).join('');

      document.getElementById('presets-single').innerHTML =
        service === 'LUBRIFICACAO' ? buildChips(lubPrices, 'new-valor') : buildChips(lavPrices, 'new-valor');
      document.getElementById('presets-dual-lav').innerHTML = buildChips(lavPrices, 'new-valor-lav');
      document.getElementById('presets-dual-lub').innerHTML = buildChips(lubPrices, 'new-valor-lub');

      document.querySelectorAll('.preset-chip').forEach(btn => {
        btn.onclick = () => {
          const inp = document.getElementById(btn.dataset.target);
          if (inp) {
            inp.value = btn.dataset.val;
            updateDualTotal();
          }
        };
      });
    }

    function setService(code) {
      service = code;
      document.querySelectorAll('.svc-btn').forEach(b => {
        const active = b.dataset.svc === code;
        b.classList.toggle('svc-btn-active', active);
        b.classList.toggle('svc-btn-inactive', !active);
      });
      const singleBox = document.getElementById('valor-single-box');
      const dualBox = document.getElementById('valor-dual-box');
      const lubBox = document.getElementById('lubrificador-box');
      if (code === 'AMBOS') {
        singleBox.classList.add('hidden');
        dualBox.classList.remove('hidden');
        lubBox.classList.remove('hidden');
        updateDualTotal();
      } else {
        singleBox.classList.remove('hidden');
        dualBox.classList.add('hidden');
        document.getElementById('valor-single-label').textContent = code === 'LUBRIFICACAO' ? 'Valor da Lubrificação (R$)' : 'Valor da Lavação (R$)';
        lubBox.classList.toggle('hidden', code !== 'LUBRIFICACAO');
      }
      renderPricePresets();
    }

    function checkDuplicatePlate() {
      const clean = CL_UTILS.normalizePlate(plateInp.value);
      const activeDup = clean.length >= 7
        ? getRecords().find(r => r.plate === clean && CL_UTILS.isActiveInQueue(r.status))
        : null;
      if (activeDup) {
        dupWarn.textContent = `Bloqueado: a placa ${CL_UTILS.formatPlateDisplay(clean)} já está na fila (${CL_UTILS.getStatusLabel(activeDup.status)}).`;
        dupWarn.classList.remove('hidden');
        submitBtn.disabled = true;
      } else {
        dupWarn.classList.add('hidden');
        submitBtn.disabled = false;
      }
      return Boolean(activeDup);
    }

    function populateChefes() {
      const sel = document.getElementById('new-chefe');
      if (!sel) return;
      const chefes = getCadastros().filter(c => c.tipo === 'CHEFE');
      let savedChefe = '';
      try { savedChefe = localStorage.getItem(CAIXA_CHEFE_KEY) || ''; } catch (e) {}
      const current = sel.value || savedChefe;
      sel.innerHTML = '<option value="">Selecione o chefe do turno...</option>' +
        chefes.map(c => `<option value="${CL_UTILS.escapeHtml(c.nome)}">${CL_UTILS.escapeHtml(c.nome)}</option>`).join('');
      if (current && chefes.some(c => c.nome === current)) sel.value = current;
      sel.onchange = () => {
        try { localStorage.setItem(CAIXA_CHEFE_KEY, sel.value); } catch (e) {}
      };
    }

    function populateLubrificadores() {
      const sel = document.getElementById('new-lubrificador');
      if (!sel) return;
      const current = sel.value;
      const lubs = getCadastros().filter(c => c.tipo === 'LUBRIFICADOR');
      sel.innerHTML = '<option value="">Selecione o lubrificador...</option>' +
        lubs.map(l => `<option value="${CL_UTILS.escapeHtml(l.nome)}">${CL_UTILS.escapeHtml(l.nome)}</option>`).join('');
      if (current && lubs.some(l => l.nome === current)) sel.value = current;
    }

    document.querySelectorAll('.svc-btn').forEach(b => b.onclick = () => setService(b.dataset.svc));
    valLavInp.addEventListener('input', updateDualTotal);
    valLubInp.addEventListener('input', updateDualTotal);
    plateInp.addEventListener('input', e => {
      const clean = CL_UTILS.normalizePlate(e.target.value);
      const type = CL_UTILS.detectPlateType(clean);
      plateHint.textContent = type ? `Formato detectado: ${type}` : '';
      checkDuplicatePlate();
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const cfg = getCfg();
      if (!CL_API.hasUrl(cfg)) {
        CL_UTILS.showToast('Planilha não conectada. Configure no Admin.', 'error');
        return;
      }
      const plate = CL_UTILS.normalizePlate(plateInp.value);
      if (plate.length < 7) {
        CL_UTILS.showToast('Digite uma placa válida.', 'error');
        return;
      }
      if (checkDuplicatePlate()) {
        CL_UTILS.showToast('Esta placa já está ativa na fila!', 'error');
        return;
      }

      let valor = 0;
      let vLav = 0;
      let vLub = 0;
      const rawObs = document.getElementById('new-obs').value.trim();
      if (service === 'AMBOS') {
        vLav = CL_UTILS.parseBRL(valLavInp.value);
        vLub = CL_UTILS.parseBRL(valLubInp.value);
        valor = Math.round((vLav + vLub) * 100) / 100;
      } else {
        valor = CL_UTILS.parseBRL(document.getElementById('new-valor').value);
      }
      if (valor <= 0) {
        CL_UTILS.showToast('Informe o valor do serviço.', 'error');
        return;
      }

      const cadastros = getCadastros();
      let responsavel = getUser().nome;
      if (mode === 'caixa') {
        const chefeSel = document.getElementById('new-chefe');
        const hasChefes = cadastros.some(c => c.tipo === 'CHEFE');
        responsavel = chefeSel ? chefeSel.value : '';
        if (hasChefes && !responsavel) {
          CL_UTILS.showToast('Selecione o chefe responsável do turno.', 'amber');
          return;
        }
        try { if (responsavel) localStorage.setItem(CAIXA_CHEFE_KEY, responsavel); } catch (err) {}
      }

      const needsLub = service === 'LUBRIFICACAO' || service === 'AMBOS';
      const lubrificador = needsLub ? document.getElementById('new-lubrificador').value : '';
      if (needsLub && !lubrificador && cadastros.some(c => c.tipo === 'LUBRIFICADOR')) {
        CL_UTILS.showToast('Selecione quem fez a lubrificação.', 'amber');
        return;
      }

      const obs = CL_UTILS.buildObsWithBreakdown(service, vLav, vLub, rawObs);
      submitBtn.disabled = true;
      submitBtn.textContent = 'Salvando...';
      try {
        const res = await CL_API.addRecord(cfg.url, {
          id: 'lav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          plate,
          date: new Date().toISOString(),
          obs,
          valor,
          status: 'AGUARDANDO_LAVAGEM',
          paidAt: '',
          responsavel,
          lubrificador,
          servico: service
        });
        const keptChefe = responsavel;
        form.reset();
        if (mode === 'caixa' && document.getElementById('new-chefe')) {
          document.getElementById('new-chefe').value = keptChefe;
        }
        setService('LAVACAO');
        plateHint.textContent = '';
        dupWarn.classList.add('hidden');
        CL_UTILS.showToast(
          res && res.queued ? 'Salvo offline! Será enviado quando a internet voltar.' : 'Placa adicionada na fila!',
          res && res.queued ? 'amber' : 'success'
        );
        if (onCreated) await onCreated();
      } catch (err) {
        CL_UTILS.showToast('Erro ao salvar: ' + err.message, 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i><span>Enviar para a Fila</span>';
        if (window.lucide) lucide.createIcons();
      }
    });

    return { populateChefes, populateLubrificadores, renderPricePresets, checkDuplicatePlate };
  },

  computeKpis(paid, cadastros, userName = '') {
    const now = Date.now();
    const todayStart = CL_UTILS.startOfDay(new Date()).getTime();
    const dNow = new Date();
    const monthStart = new Date(dNow.getFullYear(), dNow.getMonth(), 1).getTime();
    const caixaNames = new Set(
      (cadastros || []).filter(c => c.tipo === 'CAIXA').map(c => c.nome.toUpperCase())
    );

    let meu12h = 0, meu12hQ = 0, g12h = 0, g12hQ = 0, hoje = 0, hojeQ = 0, mes = 0, mesQ = 0;
    const lubCount = {};
    const chefeMonth = {};

    paid.forEach(r => {
      const t = new Date(r.paidAt || r.date).getTime();
      const v = Number(r.valor) || 0;
      if (now - t <= CL_CONFIG.MS_12H) {
        g12h += v; g12hQ++;
        if (userName && r.responsavel === userName) { meu12h += v; meu12hQ++; }
      }
      if (t >= todayStart) { hoje += v; hojeQ++; }
      if (t >= monthStart) {
        mes += v; mesQ++;
        const rawResp = (r.responsavel || '').trim();
        const ch = (!rawResp || caixaNames.has(rawResp.toUpperCase())) ? 'Sem chefe definido' : rawResp;
        chefeMonth[ch] = (chefeMonth[ch] || 0) + v;
        if ((r.servico === 'LUBRIFICACAO' || r.servico === 'AMBOS') && r.lubrificador) {
          lubCount[r.lubrificador] = (lubCount[r.lubrificador] || 0) + 1;
        }
      }
    });

    return { meu12h, meu12hQ, g12h, g12hQ, hoje, hojeQ, mes, mesQ, lubCount, chefeMonth };
  },

  bindAdvanceButtons({ getUrl, onUpdated }) {
    document.querySelectorAll('.btn-adv').forEach(btn => {
      btn.onclick = async () => {
        if (btn.disabled) return;
        const origText = btn.textContent;
        btn.disabled = true;
        btn.classList.add('opacity-60');
        btn.textContent = '...';
        try {
          const nextStatus = btn.dataset.advNext;
          const sRes = await CL_API.updateStatus(getUrl(), btn.dataset.advId, nextStatus);
          CL_UTILS.showToast(
            sRes && sRes.queued ? 'Status salvo offline (pendente sincronizar).' : 'Status atualizado: ' + CL_UTILS.getStatusLabel(nextStatus),
            sRes && sRes.queued ? 'amber' : 'success'
          );
          if (onUpdated) await onUpdated();
        } catch (err) {
          CL_UTILS.showToast('Erro: ' + err.message, 'error');
          btn.disabled = false;
          btn.classList.remove('opacity-60');
          btn.textContent = origText;
        }
      };
    });
  },

  notifyOutboxRejected(rejectedList) {
    if (!Array.isArray(rejectedList) || !rejectedList.length) return;
    const first = rejectedList[0];
    const plate = first.plate ? ` (${CL_UTILS.formatPlateDisplay(first.plate)})` : '';
    const extra = rejectedList.length > 1 ? ` (+${rejectedList.length - 1} outra(s))` : '';
    CL_UTILS.showToast(`Ação offline não sincronizada${plate}: ${first.error}${extra}`, 'error');
  },

  updateSyncIndicator(state, { pendingCount = 0, lastSyncAt = null } = {}) {
    const pill = document.getElementById('sync-status-pill');
    const dot = document.getElementById('sync-status-dot');
    const text = document.getElementById('sync-status-text');
    if (!pill || !dot || !text) return;

    const timeStr = lastSyncAt
      ? new Date(lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : '';

    if (state === 'syncing') {
      pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[11px] font-semibold transition cursor-pointer hover:bg-sky-500/30';
      dot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-pulse shrink-0';
      text.textContent = 'Sincronizando...';
      return;
    }

    if (state === 'offline') {
      pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-semibold transition cursor-pointer hover:bg-amber-500/30';
      dot.className = 'w-2 h-2 rounded-full bg-amber-400 shrink-0';
      text.textContent = pendingCount > 0 ? `Offline · ${pendingCount} pend.` : 'Offline';
      return;
    }

    if (state === 'error') {
      pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-200 text-[11px] font-semibold transition cursor-pointer hover:bg-rose-500/30';
      dot.className = 'w-2 h-2 rounded-full bg-rose-400 shrink-0';
      text.textContent = 'Erro ao atualizar';
      return;
    }

    if (pendingCount > 0) {
      pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-semibold transition cursor-pointer hover:bg-amber-500/30';
      dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0';
      text.textContent = `${pendingCount} pend.`;
      return;
    }

    pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold transition cursor-pointer hover:bg-emerald-500/25';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
    text.textContent = timeStr ? `Online · ${timeStr}` : 'Online';
  },

  initInstallPrompt(btnId = 'btn-install-pwa') {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      btn.classList.remove('hidden');
    });
    btn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) {}
      deferredPrompt = null;
      btn.classList.add('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      btn.classList.add('hidden');
    });
  },

  initHelpModal({ role, getCadastros, onManageVideos }) {
    const ROLE_CONFIG = {
      CHEFE: {
        tipo: 'TUTORIAL_CHEFE',
        title: 'Ajuda · Chefe do Lavador',
        badge: 'Celular · Pista',
        badgeCls: 'bg-emerald-100 text-emerald-800',
        steps: [
          '<strong>1. Novo Serviço:</strong> toque em <em>Novo</em> (ou <em>+ Lançar</em>), digite a placa, escolha Lavação, Lubrificação ou Os dois, toque no preço sugerido e envie para a fila.',
          '<strong>2. Acompanhar a fila:</strong> toque em <em>Iniciar</em> quando começar a lavar, <em>Finalizar</em> ao terminar (vai para Aguard. Pgto) e <em>Pagar</em> se receber na pista.',
          '<strong>3. Corrigir lançamento:</strong> enquanto o caminhão ainda está na fila, use o ícone de lápis para corrigir placa, valor, lubrificador ou observação.',
          '<strong>4. Fechar turno:</strong> no fim das 12h, toque em <em>Fechar turno</em> para copiar o resumo para o WhatsApp e passar os veículos pendentes para o próximo chefe.',
          '<strong>5. Vale Banho e Nota Fiscal:</strong> use <em>Validar Vale Banho</em> na tela inicial e a aba <em>Nota</em> para copiar o texto pronto.'
        ]
      },
      CAIXA: {
        tipo: 'TUTORIAL_CAIXA',
        title: 'Ajuda · Operador de Caixa',
        badge: 'PC · Caixa',
        badgeCls: 'bg-sky-100 text-sky-800',
        steps: [
          '<strong>1. Confirmar pagamento:</strong> acompanhe os veículos em <em>Aguard. Pgto</em> na fila e clique em <em>Confirmar Pagamento</em> quando o motorista acertar no caixa.',
          '<strong>2. Liberar Vale Banho:</strong> digite a placa em <em>Liberar Vale Banho</em> e clique em <em>Verificar</em> para conferir se está pago dentro do prazo.',
          '<strong>3. Lançar pelo Caixa:</strong> na aba <em>Novo Serviço</em>, selecione primeiro o <strong>Chefe do turno</strong> para o faturamento cair no chefe certo.',
          '<strong>4. Editar fila:</strong> antes do pagamento, clique no ícone de lápis para ajustar placa, serviço ou valor.',
          '<strong>5. Nota Fiscal:</strong> abra a aba <em>Nota Fiscal</em>, marque os serviços do cliente e clique em <em>Copiar descrição completa</em> ou <em>Copiar em 1 linha</em>.'
        ]
      },
      ADMIN: {
        tipo: 'TUTORIAL_ADMIN',
        title: 'Ajuda · Painel Admin',
        badge: 'Super Admin',
        badgeCls: 'bg-slate-900 text-white',
        steps: [
          '<strong>1. Cadastros &amp; Preços:</strong> cadastre ou edite Chefes, Caixas, Lubrificadores e botões de preço rápido. Você pode redefinir PINs pelo ícone de lápis.',
          '<strong>2. Painel &amp; Fila:</strong> acompanhe a fila em tempo real, o faturamento (12h, Hoje e Mês) e os rankings de lubrificadores e chefes.',
          '<strong>3. Histórico &amp; Edição:</strong> filtre por placa (com ou sem hífen), serviço ou período (De / Até). Apenas o Admin pode editar lançamentos já pagos ou excluir registros.',
          '<strong>4. Planilha &amp; Backup:</strong> configure o prazo do Vale Banho (sincroniza com todos os aparelhos), cadastre vídeos tutoriais e baixe backups completos em CSV ou JSON.'
        ]
      }
    };

    const meta = ROLE_CONFIG[role] || ROLE_CONFIG.CHEFE;
    let modal = document.getElementById('help-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'help-modal';
      modal.className = 'hidden fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3 sm:p-4 overflow-y-auto';
      modal.innerHTML = `
        <div class="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
          <div class="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="help-circle" class="w-5 h-5 text-emerald-400 shrink-0"></i>
              <h3 id="help-modal-title" class="text-sm sm:text-base font-bold truncate"></h3>
              <span id="help-modal-badge" class="hidden sm:inline-block text-[10px] font-bold px-2 py-0.5 rounded-full"></span>
            </div>
            <button id="help-close" type="button" class="p-1.5 rounded-lg hover:bg-white/15 text-slate-300 hover:text-white transition">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
          <div class="p-4 sm:p-5 space-y-4 overflow-y-auto">
            <div id="help-videos-section" class="space-y-3"></div>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
              <h4 class="text-xs font-extrabold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <i data-lucide="book-open" class="w-3.5 h-3.5 text-emerald-600"></i> Passo a passo rápido (funciona offline)
              </h4>
              <ul id="help-steps-list" class="space-y-1.5 text-xs text-slate-700 leading-relaxed"></ul>
            </div>
          </div>
        </div>`;
      document.body.appendChild(modal);
    }

    let selectedVideoIdx = 0;

    function clearVideoFrame() {
      const box = document.getElementById('help-player-box');
      if (box) box.innerHTML = '';
    }

    const close = () => {
      modal.classList.add('hidden');
      clearVideoFrame();
    };

    function renderVideos() {
      const sec = document.getElementById('help-videos-section');
      const rawList = (getCadastros() || []).filter(c => c.tipo === meta.tipo && c.pin);
      const videos = rawList
        .map(v => ({ id: v.id, nome: v.nome, parsed: CL_UTILS.parseYouTubeEmbed(v.pin) }))
        .filter(v => v.parsed);

      if (!videos.length) {
        sec.innerHTML = `
          <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center space-y-2">
            <div class="inline-flex w-10 h-10 rounded-xl bg-slate-200 text-slate-600 items-center justify-center">
              <i data-lucide="play-circle" class="w-5 h-5"></i>
            </div>
            <p class="text-xs font-bold text-slate-700">Nenhum vídeo tutorial cadastrado ainda para este perfil.</p>
            <p class="text-[11px] text-slate-500">Assim que o Admin adicionar os vídeos do YouTube (não listado), eles aparecerão aqui.</p>
            ${onManageVideos ? '<button id="help-go-manage" type="button" class="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">Cadastrar vídeos agora</button>' : ''}
          </div>`;
        const goBtn = document.getElementById('help-go-manage');
        if (goBtn && onManageVideos) {
          goBtn.onclick = () => { close(); onManageVideos(); };
        }
        if (window.lucide) lucide.createIcons();
        return;
      }

      if (selectedVideoIdx >= videos.length) selectedVideoIdx = 0;
      const cur = videos[selectedVideoIdx];
      const tabsHtml = videos.length > 1
        ? `<div class="flex flex-wrap gap-1.5">
            ${videos.map((v, i) => `
              <button type="button" data-vidx="${i}" class="help-vtab px-3 py-1.5 rounded-lg text-xs font-bold transition ${i === selectedVideoIdx ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}">
                ${CL_UTILS.escapeHtml(v.nome)}
              </button>`).join('')}
           </div>`
        : `<p class="text-sm font-bold text-slate-900 flex items-center gap-1.5"><i data-lucide="play-circle" class="w-4 h-4 text-rose-600"></i> ${CL_UTILS.escapeHtml(cur.nome)}</p>`;

      const playerHtml = !navigator.onLine
        ? `<div class="rounded-xl bg-amber-50 border border-amber-200 p-4 text-center text-xs text-amber-900 font-semibold">
             Sem internet no momento para carregar o vídeo do YouTube. Consulte o passo a passo abaixo.
           </div>`
        : `<div id="help-player-box" class="${cur.parsed.isShorts ? 'max-w-[280px] mx-auto aspect-[9/16]' : 'w-full aspect-video'} rounded-xl overflow-hidden bg-slate-950 shadow-inner">
             <iframe class="w-full h-full" src="${CL_UTILS.escapeHtml(cur.parsed.embedUrl)}" title="${CL_UTILS.escapeHtml(cur.nome)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
           </div>
           <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
             <span>Dica: toque no ícone de tela cheia no canto do vídeo para ampliar.</span>
             <a href="${CL_UTILS.escapeHtml(cur.parsed.watchUrl)}" target="_blank" rel="noopener noreferrer" class="font-bold text-sky-700 hover:underline whitespace-nowrap">Abrir no YouTube ↗</a>
           </div>`;

      sec.innerHTML = `${tabsHtml}${playerHtml}`;
      sec.querySelectorAll('.help-vtab').forEach(btn => {
        btn.onclick = () => {
          selectedVideoIdx = Number(btn.dataset.vidx) || 0;
          renderVideos();
        };
      });
      if (window.lucide) lucide.createIcons();
    }

    function open() {
      document.getElementById('help-modal-title').textContent = meta.title;
      const badgeEl = document.getElementById('help-modal-badge');
      badgeEl.textContent = meta.badge;
      badgeEl.className = `hidden sm:inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeCls}`;
      document.getElementById('help-steps-list').innerHTML = meta.steps.map(s => `<li class="pl-1">${s}</li>`).join('');
      renderVideos();
      modal.classList.remove('hidden');
      if (window.lucide) lucide.createIcons();
    }

    document.getElementById('help-close').onclick = close;
    this.bindModalDismiss('help-modal', close);

    const topBtn = document.getElementById('btn-help');
    if (topBtn) topBtn.onclick = open;
    const loginBtn = document.getElementById('btn-login-help');
    if (loginBtn) loginBtn.onclick = open;

    return { open, close };
  },

  initDateFilter({ onChange, onMaybeNeedAll }) {
    const fromEl = document.getElementById('hist-date-from');
    const toEl = document.getElementById('hist-date-to');
    const clearBtn = document.getElementById('hist-date-clear');
    const quickBtns = document.querySelectorAll('.hist-period-btn');

    function syncActiveBtn(preset) {
      quickBtns.forEach(b => {
        const active = preset && b.dataset.period === preset;
        b.className = 'hist-period-btn px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ' +
          (active ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700');
      });
    }

    function trigger(preset = '') {
      syncActiveBtn(preset);
      const from = fromEl ? fromEl.value : '';
      const to = toEl ? toEl.value : '';
      if (clearBtn) clearBtn.classList.toggle('hidden', !from && !to);
      if (from && onMaybeNeedAll) onMaybeNeedAll(from);
      if (onChange) onChange();
    }

    if (fromEl) fromEl.addEventListener('change', () => trigger(''));
    if (toEl) toEl.addEventListener('change', () => trigger(''));
    if (clearBtn) {
      clearBtn.onclick = () => {
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';
        trigger('');
      };
    }

    quickBtns.forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.period;
        const now = new Date();
        const today = CL_UTILS.toLocalDateInputValue(now);
        if (p === 'today') {
          if (fromEl) fromEl.value = today;
          if (toEl) toEl.value = today;
        } else if (p === '7d') {
          const d7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
          if (fromEl) fromEl.value = CL_UTILS.toLocalDateInputValue(d7);
          if (toEl) toEl.value = today;
        } else if (p === 'month') {
          const first = new Date(now.getFullYear(), now.getMonth(), 1);
          if (fromEl) fromEl.value = CL_UTILS.toLocalDateInputValue(first);
          if (toEl) toEl.value = today;
        }
        trigger(p);
      };
    });

    return {
      getRange() {
        return {
          from: fromEl ? fromEl.value : '',
          to: toEl ? toEl.value : ''
        };
      }
    };
  },

  startSmartPolling(fn, intervalMs = 30000) {
    let inFlight = false;
    let lastRun = 0;

    async function run() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      lastRun = Date.now();
      try {
        await fn();
      } finally {
        inFlight = false;
      }
    }

    setInterval(run, intervalMs);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - lastRun >= 5000) {
        run();
      }
    });
  }
};
