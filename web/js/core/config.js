// Tang core: hang so. Khong import gi tu tang tren.

// Rong = cung goc voi trang. Doi khi frontend chay rieng (Vite/nginx) thi dat
// vao day, vd 'http://localhost:8000'.
export const API_BASE = '';

export const STORAGE_KEYS = {
  tokens: 'whisper.tokens',
  theme: 'whisper.theme',
};

// Trang thai chua ket thuc -> con phai hoi lai may chu.
export const LIVE_STATUSES = ['pending', 'processing'];

export const POLL = {
  startMs: 1500,
  maxMs: 15000,
  factor: 1.6,
};

export const PAGE_SIZE = 20;
