// Ham dinh dang thuan tuy - khong DOM, khong mang, de test.

const RELATIVE = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
const DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

const UNITS = [
  ['year', 31536000], ['month', 2592000], ['day', 86400],
  ['hour', 3600], ['minute', 60],
];

/** Chuoi tu may chu khong co 'Z' se bi trinh duyet hieu la gio dia phuong. */
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' && !/[Z+]|-\d{2}:\d{2}$/.test(value.slice(10))) {
    return new Date(`${value}Z`);
  }
  return new Date(value);
}

export function relativeTime(value) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = (date.getTime() - Date.now()) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return RELATIVE.format(Math.round(seconds / size), unit);
  }
  return 'vua xong';
}

export function dateTime(value) {
  const date = toDate(value);
  return Number.isNaN(date.getTime()) ? '' : DATE_TIME.format(date);
}

export function duration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function fileSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function initials(user) {
  const source = (user?.full_name || user?.email || '?').trim();
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?';
}

export function wordCount(text) {
  return text?.trim() ? text.trim().split(/\s+/).length : 0;
}
