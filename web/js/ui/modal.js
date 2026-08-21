// Dung <dialog> co san: trinh duyet lo phan bay focus, phim Esc va lop phu.

import { h, onSubmit } from './dom.js';

function open(dialog) {
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

export function confirmDialog({
  title,
  message,
  confirmText = 'Xac nhan',
  cancelText = 'Huy',
  danger = false,
}) {
  return new Promise((resolve) => {
    let answer = false;

    const dialog = h(
      'dialog',
      { class: 'modal', onClose: () => resolve(answer) },
      h(
        'div',
        { class: 'modal-body' },
        h('h2', null, title),
        message ? h('p', { class: 'muted' }, message) : null,
      ),
      h(
        'div',
        { class: 'modal-foot' },
        h('button', {
          class: 'btn', type: 'button', textContent: cancelText,
          onClick: () => dialog.close(),
        }),
        h('button', {
          class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
          type: 'button', textContent: confirmText,
          onClick: () => { answer = true; dialog.close(); },
        }),
      ),
    );

    open(dialog);
  });
}

/** Hop thoai mot o nhap - dung cho "dat lai mat khau". */
export function promptDialog({
  title, label, type = 'text', placeholder = '', confirmText = 'Luu', minLength,
}) {
  return new Promise((resolve) => {
    let answer = null;

    const input = h('input', { class: 'input', type, placeholder, required: true, minLength });
    const form = h(
      'form',
      {
        method: 'dialog',
        onSubmit: onSubmit(() => {
          if (!input.checkValidity()) { input.reportValidity(); return; }
          answer = input.value;
          dialog.close();
        }),
      },
      h('div', { class: 'modal-body' },
        h('h2', null, title),
        h('div', { class: 'field' }, h('label', null, label), input)),
      h('div', { class: 'modal-foot' },
        h('button', { class: 'btn', type: 'button', textContent: 'Huy', onClick: () => dialog.close() }),
        h('button', { class: 'btn btn-primary', type: 'submit', textContent: confirmText })),
    );

    const dialog = h('dialog', { class: 'modal', onClose: () => resolve(answer) }, form);
    open(dialog);
    requestAnimationFrame(() => input.focus());
  });
}
