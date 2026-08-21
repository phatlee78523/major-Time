// Quan ly nguoi dung - chi admin vao duoc (router da chan truoc).

import { PAGE_SIZE } from '../core/config.js';
import { dateTime, initials } from '../core/format.js';
import { usersService } from '../services/users.service.js';
import { session } from '../store/session.js';
import { debounce, h, highlight, mount, onSubmit } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, promptDialog } from '../ui/modal.js';
import { shell } from '../ui/shell.js';
import { notify } from '../ui/toast.js';
import {
  activeBadge, busyButton, emptyState, errorState, field, pager, roleBadge, skeletonRows,
} from '../ui/widgets.js';

export async function usersView({ signal }) {
  shell.setTitle('Quan ly nguoi dung');
  shell.markActive();

  const state = { q: '', role: '', offset: 0 };

  const searchInput = h('input', { class: 'input', type: 'search', placeholder: 'Tim theo email hoac ho ten...' });
  const roleSelect = h('select', { class: 'select' },
    h('option', { value: '' }, 'Moi vai tro'),
    h('option', { value: 'admin' }, 'Admin'),
    h('option', { value: 'user' }, 'Nguoi dung'));

  const table = h('table', { class: 'table' },
    h('thead', null, h('tr', null,
      h('th', null, 'Nguoi dung'),
      h('th', null, 'Vai tro'),
      h('th', null, 'Trang thai'),
      h('th', null, 'Tham gia'),
      h('th', { class: 'actions' }, ''))),
    skeletonRows(6, 5));

  const body = h('div', { class: 'table-wrap' }, table);
  const foot = h('div', { class: 'card-foot' });
  const createSlot = h('div');

  /** Goi API roi tai lai bang; loi cua backend (vd "admin cuoi cung") hien nguyen van. */
  async function act(fn, successMessage) {
    try {
      await fn();
      if (successMessage) notify.success(successMessage);
      load();
    } catch (err) {
      notify.error(err.message);
    }
  }

  function rowNode(row) {
    const isSelf = row.id === session.user?.id;

    // Nut nam trong mot <div> flex chu khong dat flex thang len <td>: mot o bang
    // co display:flex bi loai khoi mo hinh bang, lam dut vien va nen cua hang.
    const actions = h('td', { class: 'actions' }, h(
      'div', { class: 'row-tight', style: { justifyContent: 'flex-end' } },
      h('button', {
        class: 'btn btn-sm', type: 'button', disabled: isSelf,
        title: isSelf ? 'Khong tu doi quyen cua minh duoc' : 'Doi vai tro',
        onClick: () => act(
          () => usersService.update(row.id, { role: row.role === 'admin' ? 'user' : 'admin' }),
          row.role === 'admin' ? 'Da chuyen ve nguoi dung.' : 'Da nang len admin.',
        ),
      }, icon('shield', 15), row.role === 'admin' ? 'Ha quyen' : 'Nang admin'),

      h('button', {
        class: 'btn btn-sm', type: 'button', disabled: isSelf,
        title: isSelf ? 'Khong tu khoa minh duoc' : (row.is_active ? 'Khoa tai khoan' : 'Mo khoa'),
        onClick: () => act(
          () => usersService.update(row.id, { is_active: !row.is_active }),
          row.is_active ? 'Da khoa tai khoan.' : 'Da mo khoa.',
        ),
      }, icon('lock', 15), row.is_active ? 'Khoa' : 'Mo'),

      h('button', {
        class: 'btn btn-sm', type: 'button', title: 'Dat lai mat khau',
        onClick: async () => {
          const password = await promptDialog({
            title: `Dat lai mat khau cho ${row.email}`,
            label: 'Mat khau moi (toi thieu 8 ky tu)',
            type: 'password', minLength: 8, confirmText: 'Dat lai',
          });
          if (!password) return;
          act(() => usersService.resetPassword(row.id, password),
            'Da dat lai mat khau. Nguoi dung phai dang nhap lai.');
        },
      }, icon('key', 15)),

      h('button', {
        class: 'btn btn-sm btn-danger', type: 'button', disabled: isSelf,
        title: isSelf ? 'Khong tu xoa minh duoc' : 'Xoa tai khoan',
        onClick: async () => {
          const ok = await confirmDialog({
            title: 'Xoa tai khoan nay?',
            message: `${row.email} va toan bo lich su chuyen doi cua ho se bi xoa vinh vien.`,
            confirmText: 'Xoa', danger: true,
          });
          if (ok) act(() => usersService.remove(row.id), 'Da xoa tai khoan.');
        },
      }, icon('trash', 15))));

    return h('tr', null,
      h('td', null, h('div', { class: 'user-cell' },
        h('span', { class: 'avatar' }, initials(row)),
        h('div', { style: { minWidth: '0' } },
          h('div', { class: 'truncate', style: { fontWeight: '530' } },
            highlight(row.full_name || row.email, state.q)),
          h('div', { class: 'faint truncate' },
            row.full_name ? highlight(row.email, state.q) : (isSelf ? 'Ban' : ''))))),
      h('td', null, roleBadge(row.role)),
      h('td', null, activeBadge(row.is_active)),
      h('td', { class: 'faint' }, dateTime(row.created_at)),
      actions);
  }

  async function load() {
    try {
      const page = await usersService.list(
        { q: state.q, role: state.role, limit: PAGE_SIZE, offset: state.offset },
        { signal },
      );

      if (page.items.length === 0) {
        mount(body, emptyState({
          iconName: 'users', title: 'Khong tim thay tai khoan nao',
          message: 'Thu bo bot dieu kien loc.',
        }));
      } else {
        table.tBodies[0].replaceWith(h('tbody', null, ...page.items.map(rowNode)));
        mount(body, table);
      }

      mount(foot, pager({
        total: page.total, limit: PAGE_SIZE, offset: state.offset,
        onChange: (offset) => { state.offset = offset; load(); },
      }));
    } catch (err) {
      if (err?.name === 'AbortError') return;
      mount(body, errorState(err.message, load));
      mount(foot);
    }
  }

  function toggleCreateForm() {
    if (createSlot.firstChild) { mount(createSlot); return; }

    const email = h('input', { class: 'input', type: 'email', required: true });
    const name = h('input', { class: 'input', type: 'text' });
    const password = h('input', { class: 'input', type: 'password', required: true, minLength: 8 });
    const role = h('select', { class: 'select' },
      h('option', { value: 'user' }, 'Nguoi dung'),
      h('option', { value: 'admin' }, 'Admin'));
    const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Tao tai khoan');
    const busy = busyButton(submit);

    mount(createSlot, h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Tao tai khoan moi')),
      h('form', {
        class: 'card-body',
        onSubmit: onSubmit(async (event) => {
          if (!event.target.checkValidity()) { event.target.reportValidity(); return; }
          busy.start('Dang tao...');
          try {
            await usersService.create({
              email: email.value.trim(),
              password: password.value,
              full_name: name.value.trim() || null,
              role: role.value,
            });
            notify.success('Da tao tai khoan.');
            mount(createSlot);
            state.offset = 0;
            load();
          } catch (err) {
            notify.error(err.message);
            busy.stop();
          }
        }),
      },
        h('div', { class: 'grid-2' },
          field({ id: 'n-email', label: 'Email', input: email }),
          field({ id: 'n-name', label: 'Ho ten', input: name, hint: 'Khong bat buoc' }),
          field({ id: 'n-password', label: 'Mat khau', input: password, hint: 'Toi thieu 8 ky tu' }),
          field({ id: 'n-role', label: 'Vai tro', input: role })),
        h('div', { class: 'row' },
          submit,
          h('button', { class: 'btn', type: 'button', textContent: 'Huy', onClick: () => mount(createSlot) })))));

    email.focus();
  }

  const runSearch = debounce(() => { state.offset = 0; load(); }, 350);
  searchInput.addEventListener('input', () => { state.q = searchInput.value; runSearch(); });
  roleSelect.addEventListener('change', () => {
    state.role = roleSelect.value; state.offset = 0; load();
  });

  shell.setContent(h(
    'div', { class: 'container' },
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Quan ly nguoi dung'),
        h('p', null, 'Cap tai khoan, phan quyen, khoa hoac xoa nguoi dung.')),
      h('button', {
        class: 'btn btn-primary', type: 'button', onClick: toggleCreateForm,
      }, icon('plus', 16), 'Them tai khoan')),
    createSlot,
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', { class: 'search' }, icon('search', 16), searchInput),
        roleSelect),
      body,
      foot),
  ));

  load();
}
