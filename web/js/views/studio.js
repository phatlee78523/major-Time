// Trang chinh: chon file -> tai len -> theo doi -> xem ket qua.

import { LIVE_STATUSES } from '../core/config.js';
import { duration, fileSize, relativeTime, wordCount } from '../core/format.js';
import { ApiError } from '../core/http.js';
import { pollUntil } from '../core/poll.js';
import { navigate } from '../core/router.js';
import { transcriptsService } from '../services/transcripts.service.js';
import { h, mount } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { shell } from '../ui/shell.js';
import { notify } from '../ui/toast.js';
import { copyButton, emptyState, field, statusBadge } from '../ui/widgets.js';

const LANGUAGES = [
  ['', 'Tu dong nhan dien'],
  ['vi', 'Tieng Viet'],
  ['en', 'Tieng Anh'],
  ['ja', 'Tieng Nhat'],
  ['ko', 'Tieng Han'],
  ['zh', 'Tieng Trung'],
  ['fr', 'Tieng Phap'],
];

export async function studioView({ signal }) {
  shell.setTitle('Chuyen giong noi thanh van ban');
  shell.markActive();

  // --- Trang thai cuc bo cua trang ---
  let file = null;
  let job = null; // {abort} khi dang tai len

  // --- Cac phan tu ---
  const fileInput = h('input', {
    class: 'visually-hidden', type: 'file', accept: 'audio/*,video/mp4,.m4a,.opus',
    onChange: (event) => pickFile(event.target.files[0]),
  });

  const languageSelect = h(
    'select', { class: 'select' },
    ...LANGUAGES.map(([value, label]) => h('option', { value }, label)),
  );

  const dropzone = h(
    'div',
    {
      class: 'dropzone', tabIndex: 0, role: 'button',
      'aria-label': 'Chon hoac keo tha file audio',
      onClick: () => fileInput.click(),
      onKeydown: (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fileInput.click(); }
      },
      onDragover: (event) => { event.preventDefault(); dropzone.dataset.drag = 'true'; },
      onDragleave: () => { dropzone.dataset.drag = 'false'; },
      onDrop: (event) => {
        event.preventDefault();
        dropzone.dataset.drag = 'false';
        pickFile(event.dataTransfer.files[0]);
      },
    },
  );

  const progressBar = h('div', { class: 'progress-bar', style: { width: '0%' } });
  const progressWrap = h('div', { hidden: true },
    h('div', { class: 'progress' }, progressBar));
  const progressLabel = h('p', { class: 'faint' });

  const submitButton = h('button', {
    class: 'btn btn-primary', type: 'button', disabled: true,
    onClick: () => startUpload(),
  }, icon('upload', 16), 'Bat dau chuyen doi');

  const cancelButton = h('button', {
    class: 'btn', type: 'button', hidden: true, textContent: 'Huy',
    onClick: () => job?.abort(),
  });

  const resultSlot = h('div');
  const recentSlot = h('div');
  const engineNote = h('div');

  // --- Hanh vi ---
  function renderDropzone() {
    if (file) {
      mount(dropzone,
        icon('file', 30),
        h('h3', null, file.name),
        h('p', { class: 'muted' }, `${fileSize(file.size)} - bam de chon file khac`));
    } else {
      mount(dropzone,
        icon('upload', 30),
        h('h3', null, 'Keo tha file audio vao day'),
        h('p', { class: 'muted' }, 'hoac bam de chon. Ho tro mp3, wav, m4a, mp4, webm, ogg, flac...'));
    }
  }

  function pickFile(next) {
    if (!next) return;
    file = next;
    submitButton.disabled = false;
    mount(resultSlot);
    renderDropzone();
  }

  function setProgress(percent, label) {
    progressWrap.hidden = false;
    progressBar.style.width = `${percent}%`;
    progressLabel.textContent = label;
  }

  function resetUploadUi() {
    job = null;
    cancelButton.hidden = true;
    submitButton.disabled = !file;
    submitButton.replaceChildren(icon('upload', 16), 'Bat dau chuyen doi');
  }

  async function startUpload() {
    if (!file || job) return;

    submitButton.disabled = true;
    submitButton.replaceChildren(h('span', { class: 'spinner' }), 'Dang tai len...');
    cancelButton.hidden = false;
    setProgress(0, 'Dang tai len...');
    mount(resultSlot);

    job = transcriptsService.upload(file, {
      language: languageSelect.value,
      onProgress: (percent) => setProgress(percent, `Dang tai len... ${percent}%`),
    });

    let created;
    try {
      created = await job.promise;
    } catch (err) {
      resetUploadUi();
      progressWrap.hidden = true;
      progressLabel.textContent = '';
      if (err?.name === 'AbortError') notify.info('Da huy tai len.');
      else notify.error(err instanceof ApiError ? err.message : 'Tai len that bai.');
      return;
    }

    resetUploadUi();
    setProgress(100, 'Da tai len. Dang cho may chu xu ly...');
    renderResult(created);

    // Theo doi den khi xong. Huy khi roi trang.
    try {
      const finished = await pollUntil(
        () => transcriptsService.get(created.id, { signal }),
        {
          signal,
          isDone: (row) => !LIVE_STATUSES.includes(row.status),
          onTick: (row) => renderResult(row),
        },
      );
      progressWrap.hidden = true;
      progressLabel.textContent = '';
      if (finished.status === 'done') notify.success('Chuyen doi xong.');
      else notify.error(finished.error_message || 'Xu ly that bai.');
      file = null;
      renderDropzone();
      submitButton.disabled = true;
      loadRecent();
    } catch (err) {
      if (err?.name !== 'AbortError') notify.error(err.message);
    }
  }

  function renderResult(row) {
    const live = LIVE_STATUSES.includes(row.status);

    mount(resultSlot, h(
      'div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', { class: 'truncate', style: { flex: '1', fontWeight: '580' } }, row.filename),
        statusBadge(row.status)),
      h('div', { class: 'card-body' },
        live
          ? h('div', { class: 'row-tight muted' },
              h('span', { class: 'spinner' }),
              row.status === 'pending' ? 'Dang xep hang...' : 'Dang giai ma am thanh...')
          : null,
        row.status === 'failed'
          ? h('p', { class: 'error' }, row.error_message || 'Khong ro nguyen nhan.')
          : null,
        row.text ? h('div', { class: 'transcript-text' }, row.text) : null),
      row.status === 'done'
        ? h('div', { class: 'card-foot' },
            h('span', { class: 'faint' },
              `${wordCount(row.text)} tu - ${duration(row.duration_seconds)}`),
            h('span', { class: 'spacer' }),
            copyButton(() => row.text ?? ''),
            h('a', { class: 'btn btn-sm', href: `#/transcripts/${row.id}` }, 'Mo chi tiet'))
        : null,
    ));
  }

  function recentRow(row) {
    return h(
      'tr',
      { class: 'row-link', onClick: () => navigate(`/transcripts/${row.id}`) },
      h(
        'td',
        null,
        h('div', { class: 'truncate', style: { maxWidth: '340px' } }, row.filename),
        h('div', { class: 'faint' }, relativeTime(row.created_at)),
      ),
      h('td', null, statusBadge(row.status)),
      h('td', { class: 'actions faint' }, duration(row.duration_seconds)),
    );
  }

  function recentTable(items) {
    if (items.length === 0) {
      return emptyState({
        title: 'Chua co ban ghi nao',
        message: 'File dau tien cua ban se xuat hien o day.',
      });
    }
    const table = h('table', { class: 'table' }, h('tbody', null, ...items.map(recentRow)));
    return h('div', { class: 'table-wrap' }, table);
  }

  async function loadRecent() {
    try {
      const page = await transcriptsService.list({ limit: 5 }, { signal });
      const head = h(
        'div',
        { class: 'card-head' },
        h('h2', null, 'Gan day'),
        h('span', { class: 'spacer' }),
        h('a', { class: 'btn btn-sm', href: '#/history' }, 'Xem tat ca'),
      );
      mount(recentSlot, h('div', { class: 'card' }, head, recentTable(page.items)));
    } catch (err) {
      if (err?.name !== 'AbortError') mount(recentSlot);
    }
  }

  async function loadEngine() {
    try {
      const info = await transcriptsService.engineStatus({ signal });
      if (info.available) {
        mount(engineNote);
        dropzone.dataset.disabled = 'false';
        return;
      }
      dropzone.dataset.disabled = 'true';
      submitButton.disabled = true;
      mount(engineNote, h(
        'div', { class: 'card' },
        h('div', { class: 'card-body row-tight' },
          h('span', { class: 'badge badge-warn' }, icon('alert', 14), 'Chua san sang'),
          h('span', null, info.detail)),
      ));
    } catch {
      /* khong chan nguoi dung chi vi khong hoi duoc trang thai */
    }
  }

  // --- Ve trang ---
  renderDropzone();
  shell.setContent(h(
    'div', { class: 'container' },
    engineNote,
    h('div', { class: 'card' },
      h('div', { class: 'card-body' },
        fileInput,
        dropzone,
        h('div', { class: 'row' },
          h('div', { style: { minWidth: '200px' } },
            field({ id: 'lang', label: 'Ngon ngu', input: languageSelect })),
          h('span', { class: 'spacer' })),
        progressWrap,
        progressLabel,
        h('div', { class: 'row' }, submitButton, cancelButton))),
    resultSlot,
    recentSlot,
  ));

  loadEngine();
  loadRecent();
}
