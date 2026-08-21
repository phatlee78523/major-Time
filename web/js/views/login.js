// Man hinh dang nhap / dang ky. Khong nam trong khung app.

import { ApiError } from '../core/http.js';
import { navigate } from '../core/router.js';
import { authService } from '../services/auth.service.js';
import { session } from '../store/session.js';
import { h, mount, onSubmit } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { shell } from '../ui/shell.js';
import { themeToggle } from '../ui/theme.js';
import { notify } from '../ui/toast.js';
import { busyButton, field } from '../ui/widgets.js';

function errorLine() {
  return h('p', { class: 'error', role: 'alert', hidden: true });
}

function show(node, message) {
  node.textContent = message;
  node.hidden = !message;
}

function loginForm(onDone) {
  const email = h('input', { class: 'input', type: 'email', required: true, autocomplete: 'username', placeholder: 'ban@example.com' });
  const password = h('input', { class: 'input', type: 'password', required: true, autocomplete: 'current-password', placeholder: '••••••••' });
  const error = errorLine();
  const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Dang nhap');
  const busy = busyButton(submit);

  return h(
    'form',
    {
      class: 'card-body',
      novalidate: true,
      onSubmit: onSubmit(async () => {
        show(error, '');
        busy.start('Dang dang nhap...');
        try {
          await session.login(email.value.trim(), password.value);
          onDone();
        } catch (err) {
          show(error, err instanceof ApiError ? err.message : 'Khong dang nhap duoc.');
          password.select();
        } finally {
          busy.stop();
        }
      }),
    },
    field({ id: 'login-email', label: 'Email', input: email }),
    field({ id: 'login-password', label: 'Mat khau', input: password }),
    error,
    submit,
  );
}

function registerForm(onDone) {
  const name = h('input', { class: 'input', type: 'text', autocomplete: 'name', placeholder: 'Nguyen Van A' });
  const email = h('input', { class: 'input', type: 'email', required: true, autocomplete: 'username', placeholder: 'ban@example.com' });
  const password = h('input', { class: 'input', type: 'password', required: true, minLength: 8, autocomplete: 'new-password', placeholder: 'It nhat 8 ky tu' });
  const error = errorLine();
  const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Tao tai khoan');
  const busy = busyButton(submit);

  return h(
    'form',
    {
      class: 'card-body',
      novalidate: true,
      onSubmit: onSubmit(async (event) => {
        show(error, '');
        if (!event.target.checkValidity()) {
          show(error, 'Kiem tra lai email va mat khau (toi thieu 8 ky tu).');
          return;
        }
        busy.start('Dang tao...');
        try {
          await authService.register({
            email: email.value.trim(),
            password: password.value,
            full_name: name.value.trim() || null,
          });
          // Dang ky xong dang nhap luon, khong bat go lai mat khau.
          await session.login(email.value.trim(), password.value);
          notify.success('Tao tai khoan thanh cong.');
          onDone();
        } catch (err) {
          show(error, err instanceof ApiError ? err.message : 'Khong tao duoc tai khoan.');
        } finally {
          busy.stop();
        }
      }),
    },
    field({ id: 'reg-name', label: 'Ho ten', input: name, hint: 'Khong bat buoc' }),
    field({ id: 'reg-email', label: 'Email', input: email }),
    field({ id: 'reg-password', label: 'Mat khau', input: password, hint: 'Toi thieu 8 ky tu' }),
    error,
    submit,
  );
}

export function loginView({ query } = {}) {
  shell.unmount();
  document.title = 'Dang nhap - Whisper STT';

  const root = document.getElementById('root');
  const body = h('div');
  let mode = query?.mode === 'register' ? 'register' : 'login';

  const done = () => {
    shell.mount(root);
    shell.syncNav();
    navigate(query?.next || '/');
  };

  const tabLogin = h('button', { class: 'btn btn-sm', type: 'button', textContent: 'Dang nhap' });
  const tabRegister = h('button', { class: 'btn btn-sm', type: 'button', textContent: 'Dang ky' });

  function render() {
    tabLogin.className = `btn btn-sm ${mode === 'login' ? 'btn-primary' : 'btn-ghost'}`;
    tabRegister.className = `btn btn-sm ${mode === 'register' ? 'btn-primary' : 'btn-ghost'}`;
    mount(body, mode === 'login' ? loginForm(done) : registerForm(done));
    body.querySelector('input')?.focus();
  }

  tabLogin.onclick = () => { mode = 'login'; render(); };
  tabRegister.onclick = () => { mode = 'register'; render(); };

  mount(
    root,
    h(
      'div',
      { class: 'auth-screen' },
      h(
        'div',
        { class: 'auth-card' },
        h('div', { class: 'auth-brand' },
          h('span', { class: 'brand-mark' }, icon('mic', 17)), 'Whisper STT'),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' },
            h('div', { class: 'row-tight' }, tabLogin, tabRegister),
            h('span', { class: 'spacer' }),
            themeToggle()),
          body),
        h('p', { class: 'faint', style: { textAlign: 'center' } },
          'Chuyen giong noi thanh van ban, luu lai theo tung tai khoan.'),
      ),
    ),
  );

  render();
}
