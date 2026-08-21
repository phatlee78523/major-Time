// Lich su transcript: tim kiem, loc trang thai, phan trang.

import { LIVE_STATUSES, PAGE_SIZE } from '../core/config.js';
import { duration, relativeTime, wordCount } from '../core/format.js';
import { navigate } from '../core/router.js';
import { transcriptsService } from '../services/transcripts.service.js';
import { session } from '../store/session.js';
import { debounce, h, highlight, mount } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { shell } from '../ui/shell.js';
import { notify } from '../ui/toast.js';
import {
  emptyState, errorState, pager, skeletonRows, statusBadge,
} from '../ui/widgets.js';

const STATUS_OPTIONS = [
  ['', 'Moi trang thai'],
  ['done', 'Hoan tat'],
  ['processing', 'Dang xu ly'],
  ['pending', 'Dang cho'],
  ['failed', 'That bai'],
];

export async function historyView({ signal }) {
  shell.setTitle('Lich su');
  shell.markActive();

  const state = { q: '', status: '', offset: 0 };
  let refreshTimer = null;

  const searchInput = h('input', {
    class: 'input', type: 'search', placeholder: 'Tim theo ten file hoac noi dung...',
  });
  const statusSelect = h('select', { class: 'select' },
    ...STATUS_OPTIONS.map(([value, label]) => h('option', { value }, label)));

  const tbody = skeletonRows(6, 4);
  const table = h('table', { class: 'table' },
    h('thead', null, h('tr', null,
      h('th', null, 'File'),
      h('th', null, 'Trang thai'),
      h('th', null, 'Thoi luong'),
      h('th', { class: 'actions' }, ''))),
    tbody);

  const body = h('div', { class: 'table-wrap' }, table);
  const foot = h('div', { class: 'card-foot' });

  function rowNode(row) {
    const open = () => navigate(`/transcripts/${row.id}`);

    const remove = h('button', {
      class: 'btn btn-sm btn-danger btn-icon', type: 'button', 'aria-label': `Xoa ${row.filename}`,
      onClick: async (event) => {
        event.stopPropagation();
        const ok = await confirmDialog({
          title: 'Xoa ban ghi nay?',
          message: `"${row.filename}" va ban chuyen doi cua no se bi xoa vinh vien.`,
          confirmText: 'Xoa', danger: true,
        });
        if (!ok) return;

        const tr = event.target.closest('tr');
        tr.style.opacity = '.4';
        try {
          await transcriptsService.remove(row.id);
          notify.success('Da xoa.');
          load();
        } catch (err) {
          tr.style.opacity = '';  // that bai thi tra lai nguyen trang
          notify.error(err.message);
        }
      },
    }, icon('trash', 15));

    return h('tr', { class: 'row-link', onClick: open },
      h('td', null,
        h('div', { class: 'truncate', style: { maxWidth: '380px', fontWeight: '530' } },
          highlight(row.filename, state.q)),
        h('div', { class: 'faint' },
          `${relativeTime(row.created_at)}${row.text ? ` - ${wordCount(row.text)} tu` : ''}`)),
      h('td', null, statusBadge(row.status)),
      h('td', { class: 'faint' }, duration(row.duration_seconds)),
      h('td', { class: 'actions' }, remove));
  }

  async function load() {
    clearTimeout(refreshTimer);
    try {
      const page = await transcriptsService.list(
        { q: state.q, status: state.status, limit: PAGE_SIZE, offset: state.offset },
        { signal },
      );

      if (page.items.length === 0) {
        mount(body, emptyState({
          title: state.q || state.status ? 'Khong tim thay ban ghi nao' : 'Chua co ban ghi nao',
          message: state.q || state.status
            ? 'Thu bo bot dieu kien loc.'
            : 'Tai mot file audio len de bat dau.',
          action: state.q || state.status
            ? null
            : h('a', { class: 'btn btn-primary', href: '#/' }, 'Chuyen doi file dau tien'),
        }));
      } else {
        // Chi thay <tbody>, giu nguyen <thead> va vi tri cuon.
        table.tBodies[0].replaceWith(h('tbody', null, ...page.items.map(rowNode)));
        mount(body, table);
      }

      mount(foot, pager({
        total: page.total, limit: PAGE_SIZE, offset: state.offset,
        onChange: (offset) => { state.offset = offset; load(); },
      }));

      // Con ban ghi dang chay thi tu lam moi de nguoi dung khong phai F5.
      if (page.items.some((row) => LIVE_STATUSES.includes(row.status))) {
        refreshTimer = setTimeout(load, 4000);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      mount(body, errorState(err.message, load));
      mount(foot);
    }
  }

  const runSearch = debounce(() => { state.offset = 0; load(); }, 350);
  searchInput.addEventListener('input', () => { state.q = searchInput.value; runSearch(); });
  statusSelect.addEventListener('change', () => {
    state.status = statusSelect.value; state.offset = 0; load();
  });

  // Roi trang thi dung vong lam moi.
  signal?.addEventListener('abort', () => clearTimeout(refreshTimer), { once: true });

  shell.setContent(h(
    'div', { class: 'container' },
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, 'Lich su chuyen doi'),
        h('p', null, session.isAdmin
          ? 'Ban dang xem toan bo ban ghi cua he thong.'
          : 'Cac file ban da chuyen doi.')),
      h('a', { class: 'btn btn-primary', href: '#/' }, icon('plus', 16), 'Chuyen doi moi')),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', { class: 'search' }, icon('search', 16), searchInput),
        statusSelect),
      body,
      foot),
  ));

  load();
}
