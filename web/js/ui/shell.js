// Khung ung dung: sidebar + topbar + vung noi dung.
// View chi tra ve noi dung, khong dung den khung nay.

import { currentPath, navigate } from '../core/router.js';
import { initials } from '../core/format.js';
import { session } from '../store/session.js';
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { themeToggle } from './theme.js';

const NAV = [
  { path: '/', label: 'Chuyen doi', iconName: 'mic' },
  { path: '/history', label: 'Lich su', iconName: 'history' },
  { path: '/profile', label: 'Tai khoan', iconName: 'user' },
  { path: '/users', label: 'Quan ly nguoi dung', iconName: 'users', adminOnly: true },
];

let root = null;
let els = null;

function brandMark() {
  return h('span', { class: 'brand-mark' }, icon('mic', 17));
}

function navButton(item) {
  return h(
    'a',
    { class: 'nav-item', href: `#${item.path}`, dataset: { path: item.path } },
    icon(item.iconName, 17),
    item.label,
  );
}

function buildSidebar() {
  const nav = h('nav', { class: 'nav' });
  const sidebar = h(
    'aside',
    { class: 'sidebar', id: 'sidebar' },
    h('div', { class: 'brand' }, brandMark(), 'Whisper STT'),
    nav,
    h('div', { class: 'sidebar-foot' },
      h('button', {
        class: 'nav-item', type: 'button',
        onClick: () => { session.logout(); navigate('/login'); },
      }, icon('logout', 17), 'Dang xuat')),
  );
  return { sidebar, nav };
}

export const shell = {
  /** Dung khung mot lan; cac lan sau chi thay noi dung ben trong. */
  mount(container) {
    root = container;
    const { sidebar, nav } = buildSidebar();

    const title = h('h1', null, '');
    const actions = h('div', { class: 'topbar-actions' }, themeToggle());
    const menuToggle = h(
      'button',
      {
        class: 'btn btn-icon btn-ghost menu-toggle',
        type: 'button',
        'aria-label': 'Mo menu',
        onClick: () => this.toggleSidebar(true),
      },
      icon('menu', 18),
    );

    const main = h('main', { class: 'main', id: 'main' });
    const app = h(
      'div',
      { class: 'app' },
      sidebar,
      h('header', { class: 'topbar' }, menuToggle, title, actions),
      main,
    );

    mount(root, app);
    els = { sidebar, nav, title, actions, main, app, scrim: null };

    // Chuyen trang tren dien thoai thi dong sidebar lai.
    window.addEventListener('hashchange', () => this.toggleSidebar(false));
    return main;
  },

  get isMounted() {
    return Boolean(els);
  },

  toggleSidebar(open) {
    if (!els) return;
    els.sidebar.dataset.open = String(open);
    if (open && !els.scrim) {
      els.scrim = h('button', {
        class: 'scrim', type: 'button', 'aria-label': 'Dong menu',
        onClick: () => this.toggleSidebar(false),
      });
      els.app.append(els.scrim);
    } else if (!open && els.scrim) {
      els.scrim.remove();
      els.scrim = null;
    }
  },

  /** Ve lai menu theo quyen hien tai - muc admin chi hien voi admin. */
  syncNav() {
    if (!els) return;
    const items = NAV.filter((item) => !item.adminOnly || session.isAdmin);
    mount(els.nav, ...items.map(navButton));
    this.markActive();

    const user = session.user;
    if (user) {
      const existing = els.actions.querySelector('.user-cell');
      existing?.remove();
      els.actions.prepend(
        h('a', { class: 'user-cell', href: '#/profile', title: user.email },
          h('span', { class: 'avatar' }, initials(user))),
      );
    }
  },

  markActive() {
    if (!els) return;
    const path = currentPath().split('?')[0];
    for (const link of els.nav.querySelectorAll('.nav-item')) {
      const target = link.dataset.path;
      const active = target === '/' ? path === '/' : path.startsWith(target);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  },

  setTitle(text) {
    if (els) els.title.textContent = text;
    document.title = text ? `${text} - Whisper STT` : 'Whisper STT';
  },

  setContent(...children) {
    if (!els) return;
    mount(els.main, ...children);
    els.main.scrollTop = 0;
    window.scrollTo({ top: 0 });
  },

  /** Xoa khung hoan toan - dung khi chuyen sang man hinh dang nhap. */
  unmount() {
    if (root) mount(root);
    els = null;
  },
};
