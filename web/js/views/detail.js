// Chi tiet mot ban ghi: nghe lai, sua van ban, tai xuong, xoa.

import { LIVE_STATUSES } from '../core/config.js';
import { dateTime, duration, wordCount } from '../core/format.js';
import { pollUntil } from '../core/poll.js';
import { navigate } from '../core/router.js';
import { transcriptsService } from '../services/transcripts.service.js';
import { h, mount } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { shell } from '../ui/shell.js';
import { notify } from '../ui/toast.js';
import { busyButton, copyButton, errorState, statusBadge } from '../ui/widgets.js';

function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = h('a', { href: url, download: `${filename.replace(/\.[^.]+$/, '')}.txt` });
  document.body.append(link);
  link.click();
  link.remove();
  // Tra bo nho lai; thu hoi ngay lap tuc co the huy mat lenh tai o Safari.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function detailView({ params, signal }) {
  shell.setTitle('Chi tiet ban ghi');
  shell.markActive();

  const slot = h('div', { class: 'container' });
  shell.setContent(slot);

  let row;
  try {
    row = await transcriptsService.get(params.id, { signal });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    mount(slot, errorState(
      err.status === 404 ? 'Ban ghi khong ton tai hoac ban khong co quyen xem.' : err.message,
      () => navigate('/history'),
    ));
    return;
  }

  function render() {
    const editable = row.status === 'done' || row.status === 'failed';
    const textarea = h('textarea', {
      class: 'textarea', value: row.text ?? '',
      placeholder: editable ? 'Chua co noi dung.' : '',
      style: { minHeight: '260px' },
    });

    const save = h('button', { class: 'btn btn-primary', type: 'button' }, icon('check', 16), 'Luu thay doi');
    const busy = busyButton(save);
    save.onclick = async () => {
      busy.start('Dang luu...');
      try {
        row = await transcriptsService.update(row.id, { text: textarea.value });
        notify.success('Da luu.');
        render();
      } catch (err) {
        notify.error(err.message);
        busy.stop();
      }
    };

    const remove = h('button', {
      class: 'btn btn-danger', type: 'button',
      onClick: async () => {
        const ok = await confirmDialog({
          title: 'Xoa ban ghi nay?',
          message: `"${row.filename}" se bi xoa vinh vien.`,
          confirmText: 'Xoa', danger: true,
        });
        if (!ok) return;
        try {
          await transcriptsService.remove(row.id);
          notify.success('Da xoa.');
          navigate('/history');
        } catch (err) {
          notify.error(err.message);
        }
      },
    }, icon('trash', 16), 'Xoa');

    mount(slot,
      h('div', { class: 'page-head' },
        h('div', null,
          h('a', { class: 'btn btn-sm btn-ghost', href: '#/history' }, icon('back', 15), 'Lich su'),
          h('h1', { style: { marginTop: '6px', overflowWrap: 'anywhere' } }, row.filename),
          h('p', null, dateTime(row.created_at))),
        statusBadge(row.status)),

      h('div', { class: 'card' },
        h('div', { class: 'card-body' },
          h('div', { class: 'grid-3' },
            h('div', { class: 'stat' },
              h('span', { class: 'stat-value' }, duration(row.duration_seconds)),
              h('span', { class: 'stat-label' }, 'Thoi luong')),
            h('div', { class: 'stat' },
              h('span', { class: 'stat-value' }, String(wordCount(row.text))),
              h('span', { class: 'stat-label' }, 'So tu')),
            h('div', { class: 'stat' },
              h('span', { class: 'stat-value' }, row.language || '--'),
              h('span', { class: 'stat-label' }, `Ngon ngu${row.model_name ? ` - ${row.model_name}` : ''}`))))),

      row.has_audio
        ? h('div', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', null, 'Nghe lai')),
            h('div', { class: 'card-body' },
              h('audio', { controls: true, preload: 'none', src: transcriptsService.audioUrl(row.id) })))
        : null,

      row.status === 'failed'
        ? h('div', { class: 'card' },
            h('div', { class: 'card-body' },
              h('p', { class: 'error' }, row.error_message || 'Xu ly that bai, khong ro nguyen nhan.')))
        : null,

      LIVE_STATUSES.includes(row.status)
        ? h('div', { class: 'card' },
            h('div', { class: 'card-body row-tight muted' },
              h('span', { class: 'spinner' }), 'Dang xu ly, trang se tu cap nhat...'))
        : h('div', { class: 'card' },
            h('div', { class: 'card-head' },
              h('h2', null, 'Ban chuyen doi'),
              h('span', { class: 'spacer' }),
              copyButton(() => row.text ?? ''),
              h('button', {
                class: 'btn btn-sm', type: 'button',
                onClick: () => downloadText(row.filename, row.text ?? ''),
              }, icon('download', 15), 'Tai .txt')),
            h('div', { class: 'card-body' }, textarea),
            h('div', { class: 'card-foot' }, save, h('span', { class: 'spacer' }), remove)),
    );
  }

  render();

  // Van dang chay -> theo doi den khi xong roi ve lai.
  if (LIVE_STATUSES.includes(row.status)) {
    try {
      row = await pollUntil(
        () => transcriptsService.get(params.id, { signal }),
        { signal, isDone: (value) => !LIVE_STATUSES.includes(value.status) },
      );
      render();
    } catch (err) {
      if (err?.name !== 'AbortError') notify.error(err.message);
    }
  }
}
