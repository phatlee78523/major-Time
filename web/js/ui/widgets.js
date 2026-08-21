// Manh giao dien dung lai o nhieu trang.

import { h } from './dom.js';
import { icon } from './icons.js';

const STATUS = {
  pending:    { label: 'Dang cho',    cls: 'badge-warn',   live: true },
  processing: { label: 'Dang xu ly',  cls: 'badge-info',   live: true },
  done:       { label: 'Hoan tat',    cls: 'badge-ok',     live: false },
  failed:     { label: 'That bai',    cls: 'badge-danger', live: false },
};

export function statusBadge(status) {
  const meta = STATUS[status] ?? { label: status, cls: '', live: false };
  return h(
    'span',
    { class: `badge ${meta.cls} ${meta.live ? 'badge-pulse' : ''}` },
    h('span', { class: 'badge-dot' }),
    meta.label,
  );
}

export function roleBadge(role) {
  return role === 'admin'
    ? h('span', { class: 'badge badge-accent' }, 'Admin')
    : h('span', { class: 'badge' }, 'Nguoi dung');
}

export function activeBadge(isActive) {
  return isActive
    ? h('span', { class: 'badge badge-ok' }, h('span', { class: 'badge-dot' }), 'Hoat dong')
    : h('span', { class: 'badge badge-danger' }, h('span', { class: 'badge-dot' }), 'Bi khoa');
}

export function emptyState({ iconName = 'inbox', title, message, action = null }) {
  return h(
    'div',
    { class: 'empty' },
    icon(iconName, 34),
    h('h3', null, title),
    message ? h('p', null, message) : null,
    action,
  );
}

export function errorState(message, onRetry) {
  return emptyState({
    iconName: 'alert',
    title: 'Khong tai duoc du lieu',
    message,
    action: onRetry
      ? h('button', { class: 'btn', type: 'button', textContent: 'Thu lai', onClick: onRetry })
      : null,
  });
}

/** Khung xam nhap nhay - giu nguyen chieu cao nen trang khong giat khi co du lieu. */
export function skeletonRows(rows = 5, cols = 4) {
  return h(
    'tbody',
    null,
    ...Array.from({ length: rows }, () =>
      h(
        'tr',
        null,
        ...Array.from({ length: cols }, (_, i) =>
          h('td', null, h('div', {
            class: 'skeleton',
            style: { height: '14px', width: i === 0 ? '62%' : '38%' },
          })),
        ),
      ),
    ),
  );
}

export function pager({ total, limit, offset, onChange }) {
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + limit, total);
  const canPrev = offset > 0;
  const canNext = to < total;

  return h(
    'div',
    { class: 'pager' },
    h('span', { class: 'info' }, total === 0 ? 'Khong co ket qua' : `${from}-${to} / ${total}`),
    h('span', { class: 'spacer' }),
    h('button', {
      class: 'btn btn-sm', type: 'button', textContent: 'Truoc',
      disabled: !canPrev, onClick: () => onChange(Math.max(0, offset - limit)),
    }),
    h('button', {
      class: 'btn btn-sm', type: 'button', textContent: 'Sau',
      disabled: !canNext, onClick: () => onChange(offset + limit),
    }),
  );
}

export function field({ label, input, hint = null, id }) {
  if (id) input.id = id;
  return h(
    'div',
    { class: 'field' },
    h('label', id ? { htmlFor: id } : null, label),
    input,
    hint ? h('span', { class: 'hint' }, hint) : null,
  );
}

/** Nut co trang thai "dang chay" - chan bam hai lan va cho thay no dang lam viec. */
export function busyButton(button) {
  const original = [...button.childNodes];
  return {
    start(text = 'Dang xu ly...') {
      button.disabled = true;
      button.replaceChildren(h('span', { class: 'spinner' }), text);
    },
    stop() {
      button.disabled = false;
      button.replaceChildren(...original);
    },
  };
}

export function copyButton(getText) {
  return h(
    'button',
    {
      class: 'btn btn-sm',
      type: 'button',
      onClick: async (event) => {
        const button = event.currentTarget;
        try {
          await navigator.clipboard.writeText(getText());
          button.replaceChildren(icon('check', 15), 'Da chep');
        } catch {
          button.replaceChildren(icon('alert', 15), 'Khong chep duoc');
        }
        setTimeout(() => button.replaceChildren(icon('copy', 15), 'Chep'), 1800);
      },
    },
    icon('copy', 15),
    'Chep',
  );
}
