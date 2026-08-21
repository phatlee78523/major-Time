// Sang/toi. Mac dinh theo he dieu hanh, nguoi dung chon thi ghi de.

import { themeStore } from '../core/storage.js';
import { h } from './dom.js';
import { icon } from './icons.js';

const media = window.matchMedia('(prefers-color-scheme: dark)');

function effective() {
  return themeStore.get() ?? (media.matches ? 'dark' : 'light');
}

function paint(theme) {
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0e1014' : '#f6f7f9');
}

export function initTheme() {
  paint(effective());
  // Chua chon tay thi doi theo he dieu hanh ngay lap tuc.
  media.addEventListener('change', () => {
    if (!themeStore.get()) paint(effective());
  });
}

export function themeToggle() {
  const button = h('button', {
    class: 'btn btn-icon btn-ghost',
    type: 'button',
    title: 'Doi giao dien sang/toi',
    'aria-label': 'Doi giao dien sang/toi',
  });

  const render = () => {
    button.replaceChildren(icon(effective() === 'dark' ? 'sun' : 'moon', 17));
  };

  button.addEventListener('click', () => {
    const next = effective() === 'dark' ? 'light' : 'dark';
    themeStore.set(next);
    paint(next);
    render();
  });

  render();
  return button;
}
