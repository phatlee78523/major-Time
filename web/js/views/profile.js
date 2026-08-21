// Tai khoan cua chinh minh: sua ho ten, doi mat khau.

import { dateTime, initials } from '../core/format.js';
import { navigate } from '../core/router.js';
import { authService } from '../services/auth.service.js';
import { tokens } from '../core/storage.js';
import { session } from '../store/session.js';
import { h, onSubmit } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { shell } from '../ui/shell.js';
import { notify } from '../ui/toast.js';
import { busyButton, field, roleBadge } from '../ui/widgets.js';

export async function profileView() {
  shell.setTitle('Tai khoan');
  shell.markActive();

  const user = session.user;

  // --- Ho ten ---
  const nameInput = h('input', { class: 'input', type: 'text', value: user.full_name ?? '' });
  const saveName = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Luu');
  const busyName = busyButton(saveName);

  const profileForm = h('form', {
    class: 'card-body',
    onSubmit: onSubmit(async () => {
      busyName.start('Dang luu...');
      try {
        session.set(await authService.updateProfile({ full_name: nameInput.value.trim() || null }));
        shell.syncNav();
        notify.success('Da cap nhat thong tin.');
      } catch (err) {
        notify.error(err.message);
      } finally {
        busyName.stop();
      }
    }),
  },
    field({ id: 'p-name', label: 'Ho ten', input: nameInput }),
    field({
      id: 'p-email', label: 'Email',
      input: h('input', { class: 'input', type: 'email', value: user.email, disabled: true }),
      hint: 'Email khong doi duoc. Can doi thi nho admin tao tai khoan moi.',
    }),
    h('div', { class: 'row' }, saveName));

  // --- Mat khau ---
  const currentInput = h('input', { class: 'input', type: 'password', required: true, autocomplete: 'current-password' });
  const newInput = h('input', { class: 'input', type: 'password', required: true, minLength: 8, autocomplete: 'new-password' });
  const confirmInput = h('input', { class: 'input', type: 'password', required: true, minLength: 8, autocomplete: 'new-password' });
  const pwError = h('p', { class: 'error', role: 'alert', hidden: true });
  const savePassword = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('key', 16), 'Doi mat khau');
  const busyPassword = busyButton(savePassword);

  const passwordForm = h('form', {
    class: 'card-body',
    novalidate: true,
    onSubmit: onSubmit(async (event) => {
      pwError.hidden = true;

      if (newInput.value !== confirmInput.value) {
        pwError.textContent = 'Hai o mat khau moi khong khop.';
        pwError.hidden = false;
        return;
      }
      if (!event.target.checkValidity()) {
        pwError.textContent = 'Mat khau moi phai tu 8 ky tu tro len.';
        pwError.hidden = false;
        return;
      }

      busyPassword.start('Dang doi...');
      try {
        // Backend tra cap token moi - thay ngay de phien nay khong bi dang xuat.
        tokens.set(await authService.changePassword(currentInput.value, newInput.value));
        event.target.reset();
        notify.success('Da doi mat khau. Cac thiet bi khac se phai dang nhap lai.');
      } catch (err) {
        pwError.textContent = err.message;
        pwError.hidden = false;
      } finally {
        busyPassword.stop();
      }
    }),
  },
    field({ id: 'p-current', label: 'Mat khau hien tai', input: currentInput }),
    field({ id: 'p-new', label: 'Mat khau moi', input: newInput, hint: 'Toi thieu 8 ky tu' }),
    field({ id: 'p-confirm', label: 'Nhap lai mat khau moi', input: confirmInput }),
    pwError,
    h('div', { class: 'row' }, savePassword));

  shell.setContent(h(
    'div', { class: 'container container-narrow' },
    h('div', { class: 'page-head' },
      h('div', { class: 'row-tight' },
        h('span', { class: 'avatar', style: { width: '46px', height: '46px', fontSize: '1rem' } },
          initials(user)),
        h('div', null,
          h('h1', null, user.full_name || user.email),
          h('div', { class: 'row-tight', style: { marginTop: '4px' } },
            roleBadge(user.role),
            h('span', { class: 'faint' }, `Tham gia ${dateTime(user.created_at)}`))))),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Thong tin')),
      profileForm),

    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Doi mat khau')),
      passwordForm),

    h('div', { class: 'card' },
      h('div', { class: 'card-body row' },
        h('div', null,
          h('h2', null, 'Dang xuat'),
          h('p', { class: 'muted' }, 'Ket thuc phien tren thiet bi nay.')),
        h('span', { class: 'spacer' }),
        h('button', {
          class: 'btn btn-danger', type: 'button',
          onClick: () => { session.logout(); navigate('/login'); },
        }, icon('logout', 16), 'Dang xuat'))),
  ));
}
