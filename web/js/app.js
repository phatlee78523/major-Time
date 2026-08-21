// Diem vao: khoi tao, dinh tuyen, chan quyen.

import { bus, EVENTS } from './core/events.js';
import { createRouter, currentPath, navigate } from './core/router.js';
import { session } from './store/session.js';
import { h, mount } from './ui/dom.js';
import { shell } from './ui/shell.js';
import { initTheme } from './ui/theme.js';
import { notify } from './ui/toast.js';
import { detailView } from './views/detail.js';
import { historyView } from './views/history.js';
import { loginView } from './views/login.js';
import { profileView } from './views/profile.js';
import { studioView } from './views/studio.js';
import { usersView } from './views/users.js';

const root = document.getElementById('root');

/** View trong khung app can co shell; man hinh dang nhap thi khong. */
function inShell(view) {
  return async (context) => {
    if (!shell.isMounted) {
      shell.mount(root);
      shell.syncNav();
    }
    await view(context);
  };
}

const routes = [
  { path: '/login', view: loginView, public: true },
  { path: '/', view: inShell(studioView) },
  { path: '/history', view: inShell(historyView) },
  { path: '/transcripts/:id', view: inShell(detailView) },
  { path: '/profile', view: inShell(profileView) },
  { path: '/users', view: inShell(usersView), adminOnly: true },
];

const router = createRouter({
  routes,

  // Chay truoc moi lan chuyen trang. Tra ve duong dan = chuyen huong.
  resolve(route, path) {
    if (!route) return null;

    if (route.public) {
      // Da dang nhap roi ma vao /login thi day ve trang chinh.
      return session.isAuthenticated ? '/' : null;
    }
    if (!session.isAuthenticated) {
      // Nho lai trang dang muon vao de dang nhap xong quay lai dung cho.
      const next = encodeURIComponent(path);
      return `/login?next=${next}`;
    }
    if (route.adminOnly && !session.isAdmin) {
      notify.error('Chuc nang nay chi danh cho admin.');
      return '/';
    }
    return null;
  },

  notFound() {
    if (!session.isAuthenticated) {
      navigate('/login', { replace: true });
      return;
    }
    if (!shell.isMounted) {
      shell.mount(root);
      shell.syncNav();
    }
    shell.setTitle('Khong tim thay trang');
    shell.setContent(h('div', { class: 'container container-narrow' },
      h('div', { class: 'card' }, h('div', { class: 'card-body' },
        h('h1', null, '404'),
        h('p', { class: 'muted' }, `Khong co trang "${currentPath()}".`),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-primary', href: '#/' }, 'Ve trang chinh'))))));
  },
});

// Token het han giua chung: don khung, bao mot lan, day ve dang nhap.
bus.on(EVENTS.sessionExpired, () => {
  shell.unmount();
  notify.error('Phien dang nhap da het han. Vui long dang nhap lai.');
  navigate('/login', { replace: true });
});

// Vai tro doi (vd bi ha quyen) -> ve lai menu cho khop.
bus.on(EVENTS.sessionChanged, () => {
  if (shell.isMounted) shell.syncNav();
});

function bootScreen() {
  mount(root, h('div', { class: 'auth-screen' },
    h('div', { class: 'row-tight muted' }, h('span', { class: 'spinner' }), 'Dang tai...')));
}

async function boot() {
  initTheme();
  bootScreen();
  // Xac thuc token dang co truoc khi ve trang, de khong nhap nhay tu man hinh
  // dang nhap sang trang chinh.
  await session.restore();
  router.start();
}

boot();
