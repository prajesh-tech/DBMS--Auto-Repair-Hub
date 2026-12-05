// All user-controlled text interpolated into trusted markup passes through this helper.
window.escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

window.trapDialogFocus = (dialog, onEscape) => {
  const previous = document.activeElement;
  const background = [...document.body.children].filter(element => element !== dialog && !['SCRIPT', 'LINK'].includes(element.tagName));
  const oldInert = background.map(element => element.inert);
  background.forEach(element => { element.inert = true; });
  const focusable = () => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')]
    .filter(element => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
  const keydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); onEscape(); }
    if (event.key !== 'Tab') return;
    const items = focusable();
    if (!items.length) { event.preventDefault(); dialog.focus(); return; }
    const first = items[0]; const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  };
  dialog.tabIndex = -1;
  dialog.addEventListener('keydown', keydown);
  (focusable()[0] || dialog).focus();
  return () => {
    dialog.removeEventListener('keydown', keydown);
    background.forEach((element, index) => { element.inert = oldInert[index]; });
    if (previous && previous.isConnected) previous.focus();
  };
};

window.listState = (id, state, message, action) => {
  const body = document.getElementById(id);
  if (!body) return;
  body.replaceChildren();
  const row = body.insertRow();
  const cell = row.insertCell();
  cell.colSpan = body.closest('table').querySelectorAll('thead th').length || 1;
  cell.className = 'list-state';
  cell.setAttribute('role', 'status');

  const wrap = document.createElement('div');
  wrap.className = 'list-state-inner';

  if (state === 'loading') {
    const sk1 = document.createElement('div');
    sk1.className = 'skeleton-line w-48';
    const sk2 = document.createElement('div');
    sk2.className = 'skeleton-line w-32';
    wrap.append(sk1, sk2);
  }

  const msg = document.createElement('span');
  msg.textContent = message;
  wrap.appendChild(msg);

  if (state === 'error' && typeof action === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-sm';
    button.textContent = 'Retry';
    button.addEventListener('click', action);
    wrap.appendChild(button);
  } else if (state === 'empty' && action && typeof action.onClick === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-sm';
    button.textContent = action.label || 'Reset';
    button.addEventListener('click', action.onClick);
    wrap.appendChild(button);
  }

  cell.appendChild(wrap);
};
