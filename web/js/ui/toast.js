import { h } from './dom.js';
import { icon } from './icons.js';

const MAX_VISIBLE = 3;

let host = null;

function container() {
  if (!host) {
    host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  return host;
}

export function toast(message, { tone = 'info', timeout = 4500 } = {}) {
  const node = h(
    'div',
    { class: 'toast', dataset: { tone } },
    h('p', null, message),
    h(
      'button',
      { class: 'btn btn-icon btn-ghost', 'aria-label': 'Dong', onClick: () => remove() },
      icon('close', 15),
    ),
  );

  let timer;
  function remove() {
    clearTimeout(timer);
    node.remove();
  }

  const host_ = container();
  host_.append(node);
  // Thao tac nhanh lien tiep de dun len ca chong che mat noi dung; giu lai
  // may cai moi nhat thoi.
  while (host_.children.length > MAX_VISIBLE) host_.firstElementChild.remove();

  if (timeout) timer = setTimeout(remove, timeout);
  return remove;
}

export const notify = {
  success: (msg) => toast(msg, { tone: 'success' }),
  error: (msg) => toast(msg, { tone: 'error', timeout: 7000 }),
  info: (msg) => toast(msg, { tone: 'info' }),
};
