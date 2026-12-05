const Modal = {
  overlay: null,
  open({ title, bodyHTML, onConfirm, confirmText = 'Save', cancelText = 'Cancel', confirmType = 'primary', onCancel }) {
    this.close();
    this.onCancel = onCancel;
    const overlay = document.createElement('div');
    overlay.id = 'globalModalOverlay';
    overlay.className = 'modal-overlay active';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'globalModalTitle');

    const confirmClass = confirmType === 'danger' ? 'btn btn-danger' : 'btn';
    overlay.innerHTML = `<div class="modal-dialog"><div class="modal-header"><h3 id="globalModalTitle"></h3><button type="button" class="modal-close-btn" data-modal-close aria-label="Close dialog"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></div><div class="modal-body" id="globalModalBody"></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-modal-close>${escapeHTML(cancelText)}</button><button type="button" class="${confirmClass}" id="modalConfirmBtn">${escapeHTML(confirmText)}</button></div></div>`;
    overlay.querySelector('#globalModalTitle').textContent = title;
    overlay.querySelector('#globalModalBody').innerHTML = bodyHTML;
    document.body.appendChild(overlay);
    this.overlay = overlay;

    const cancel = () => {
      const callback = this.onCancel;
      this.close();
      if (callback) callback();
    };

    overlay.querySelectorAll('[data-modal-close]').forEach(button => button.addEventListener('click', cancel));
    overlay.addEventListener('click', event => {
      if (event.target === overlay) cancel();
    });

    const confirm = overlay.querySelector('#modalConfirmBtn');
    confirm.addEventListener('click', async () => {
      confirm.disabled = true;
      try {
        if (onConfirm) await onConfirm();
      } catch (err) {
        Toast.error(err.message);
      } finally {
        confirm.disabled = false;
      }
    });

    overlay.querySelectorAll('input, select').forEach(input => input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirm.click();
      }
    }));

    this.releaseFocus = trapDialogFocus(overlay, cancel);
  },
  confirm({ title = 'Confirm Action', message, onConfirm }) {
    this.open({
      title,
      bodyHTML: `<p>${escapeHTML(message)}</p>`,
      confirmText: 'Delete',
      confirmType: 'danger',
      onConfirm: async () => {
        if (onConfirm) await onConfirm();
        this.close();
      }
    });
  },
  close() {
    if (this.releaseFocus) {
      this.releaseFocus();
      this.releaseFocus = null;
    }
    if (this.overlay) {
      this.overlay.remove();
      this.overlay = null;
    }
  }
};
window.Modal = Modal;
