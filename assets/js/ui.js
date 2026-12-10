window.StocklyUI = (() => {
  const BLADES = Array.from({ length: 12 }, () => '<span></span>').join('');
  let dialogModalEl = null;
  let dialogModalInstance = null;

  function ensureToastStack() {
    let stack = document.getElementById('stkToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'stkToastStack';
      stack.className = 'stk-toast-stack';
      document.body.appendChild(stack);
    }
    return stack;
  }

  function ensureDialogModal() {
    if (dialogModalEl) return { el: dialogModalEl, modal: dialogModalInstance };

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal fade" id="stkDialogModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 440px;">
          <div class="modal-content stk-dialog-card">
            <div class="stk-dialog-bar" id="stkDialogBar"></div>
            <div class="modal-body p-4">
              <div class="d-flex align-items-start gap-3">
                <div class="stk-dialog-icon" id="stkDialogIcon"></div>
                <div class="flex-grow-1 min-w-0">
                  <h5 class="font-display h6 mb-1" id="stkDialogTitle"></h5>
                  <p class="small text-secondary mb-0" id="stkDialogMessage"></p>
                </div>
              </div>

              <div class="mt-3 d-none" id="stkDialogInputWrap">
                <label class="form-label small fw-medium mb-1" id="stkDialogInputLabel" for="stkDialogInput"></label>
                <input type="text" class="form-control form-control-sm" id="stkDialogInput" autocomplete="off">
                <div class="invalid-feedback small" id="stkDialogInputErr">Preencha este campo para continuar.</div>
              </div>
            </div>
            <div class="modal-footer border-0 pt-0 px-4 pb-4 d-flex justify-content-end gap-2">
              <button type="button" class="btn btn-light btn-sm px-3" id="stkDialogCancel">Cancelar</button>
              <button type="button" class="btn btn-sm px-3 fw-semibold" id="stkDialogConfirm">Confirmar</button>
            </div>
          </div>
        </div>
      </div>
    `;
    dialogModalEl = wrap.firstElementChild;
    document.body.appendChild(dialogModalEl);
    dialogModalInstance = new bootstrap.Modal(dialogModalEl);
    return { el: dialogModalEl, modal: dialogModalInstance };
  }

  /**
   * Exibe/oculta Apple-style Activity Indicator dentro de um container específico.
   */
  function setLoading(target, active, label = '') {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;

    const existing = el.querySelector(':scope > .stk-loader-overlay');
    if (active) {
      el.classList.add('stk-loading-host');
      if (existing) return;
      const overlay = document.createElement('div');
      overlay.className = 'stk-loader-overlay';
      overlay.innerHTML = `
        <div class="stk-activity-indicator" role="status" aria-label="Carregando">${BLADES}</div>
        ${label ? `<span class="small fw-medium text-secondary">${label}</span>` : ''}
      `;
      el.appendChild(overlay);
    } else if (existing) {
      existing.remove();
    }
  }

  /**
   * Toast no canto da tela com barra de contagem regressiva (carregamento reverso).
   */
  function toast(message, type = 'success', duration = 4200, title = '') {
    const stack = ensureToastStack();
    const icons = {
      success: 'ph-fill ph-check-circle',
      error:   'ph-fill ph-x-circle',
      warning: 'ph-fill ph-warning-circle',
      info:    'ph-fill ph-info'
    };
    const defaultTitles = {
      success: 'Tudo certo',
      error:   'Algo deu errado',
      warning: 'Atenção',
      info:    'Informação'
    };

    const node = document.createElement('div');
    node.className = `stk-toast ${type}`;
    node.innerHTML = `
      <div class="stk-toast-body">
        <i class="${icons[type] || icons.info} stk-toast-icon"></i>
        <div class="flex-grow-1">
          <div class="fw-semibold small">${title || defaultTitles[type]}</div>
          <div class="small text-secondary">${message}</div>
        </div>
        <button type="button" class="btn-close" style="font-size:0.65rem" aria-label="Fechar"></button>
      </div>
      <div class="stk-toast-progress" style="animation-duration:${duration}ms"></div>
    `;

    const close = () => {
      node.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
      node.style.opacity = '0';
      node.style.transform = 'translateX(14px)';
      setTimeout(() => node.remove(), 190);
    };

    const bar = node.querySelector('.stk-toast-progress');
    bar.addEventListener('animationend', close);
    node.querySelector('.btn-close').addEventListener('click', close);

    stack.appendChild(node);
  }

  /**
   * Modal estilizado de confirmação (e prompt opcional) no padrão Stockly.
   * Retorna Promise<{ confirmed: boolean, value: string }>.
   */
  function confirm({
    title = 'Confirmar ação',
    message = '',
    variant = 'warning',
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    showInput = false,
    inputLabel = '',
    inputPlaceholder = '',
    inputRequired = false,
    hideCancel = false
  } = {}) {
    return new Promise((resolve) => {
      const { el, modal } = ensureDialogModal();

      const icons = {
        success: 'ph-fill ph-check-circle',
        warning: 'ph-fill ph-warning',
        danger:  'ph-fill ph-trash',
        info:    'ph-fill ph-info'
      };
      const btnClasses = {
        success: 'btn btn-stockly btn-sm px-3',
        warning: 'btn btn-warning text-dark btn-sm px-3 fw-semibold',
        danger:  'btn btn-danger btn-sm px-3 fw-semibold',
        info:    'btn btn-primary btn-sm px-3 fw-semibold'
      };

      const bar = el.querySelector('#stkDialogBar');
      const ico = el.querySelector('#stkDialogIcon');
      const ttl = el.querySelector('#stkDialogTitle');
      const msg = el.querySelector('#stkDialogMessage');
      const inpWrap = el.querySelector('#stkDialogInputWrap');
      const inpLbl = el.querySelector('#stkDialogInputLabel');
      const inp = el.querySelector('#stkDialogInput');
      const btnCancel = el.querySelector('#stkDialogCancel');
      const btnConfirm = el.querySelector('#stkDialogConfirm');

      bar.className = `stk-dialog-bar ${variant}`;
      ico.className = `stk-dialog-icon ${variant}`;
      ico.innerHTML = `<i class="${icons[variant] || icons.warning}"></i>`;
      ttl.textContent = title;
      msg.textContent = message;

      inpWrap.classList.toggle('d-none', !showInput);
      inpLbl.textContent = inputLabel;
      inp.placeholder = inputPlaceholder;
      inp.value = '';
      inp.classList.remove('is-invalid');

      btnCancel.textContent = cancelText;
      btnCancel.classList.toggle('d-none', hideCancel);
      btnConfirm.textContent = confirmText;
      btnConfirm.className = btnClasses[variant] || btnClasses.success;

      let settled = false;
      const finish = (confirmed, value = '') => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ confirmed, value });
      };

      const onConfirm = () => {
        const val = inp.value.trim();
        if (showInput && inputRequired && !val) {
          inp.classList.add('is-invalid');
          inp.focus();
          return;
        }
        finish(true, val);
        modal.hide();
      };

      const onCancel = () => {
        finish(false, '');
        modal.hide();
      };

      const onKeyDown = (ev) => {
        if (ev.key === 'Enter' && showInput) {
          ev.preventDefault();
          onConfirm();
        }
      };

      const onHidden = () => finish(false, '');
      const onShown = () => {
        if (showInput) inp.focus();
        else btnConfirm.focus();
      };

      const cleanup = () => {
        btnConfirm.removeEventListener('click', onConfirm);
        btnCancel.removeEventListener('click', onCancel);
        inp.removeEventListener('keydown', onKeyDown);
        el.removeEventListener('hidden.bs.modal', onHidden);
        el.removeEventListener('shown.bs.modal', onShown);
      };

      btnConfirm.addEventListener('click', onConfirm);
      btnCancel.addEventListener('click', onCancel);
      inp.addEventListener('keydown', onKeyDown);
      el.addEventListener('hidden.bs.modal', onHidden);
      el.addEventListener('shown.bs.modal', onShown);

      modal.show();
    });
  }

  /**
   * Modal estilizado de aviso (substitui window.alert).
   */
  function alert(message, { title = 'Aviso', variant = 'info', confirmText = 'Entendi' } = {}) {
    return confirm({ title, message, variant, confirmText, hideCancel: true });
  }

  return { setLoading, toast, confirm, alert };
})();