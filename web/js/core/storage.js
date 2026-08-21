// Boc localStorage: Safari o che do rieng tu nem loi ngay khi ghi, va JSON
// hong khong duoc lam sap ca app.

import { STORAGE_KEYS } from './config.js';

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* het dung luong hoac bi chan - bo qua, app van chay trong phien nay */
  }
}

let cache = read(STORAGE_KEYS.tokens);

export const tokens = {
  get access() {
    return cache?.access_token ?? null;
  },
  get refresh() {
    return cache?.refresh_token ?? null;
  },
  get isSet() {
    return Boolean(cache?.access_token);
  },
  set(pair) {
    cache = pair;
    write(STORAGE_KEYS.tokens, pair);
  },
  clear() {
    cache = null;
    write(STORAGE_KEYS.tokens, null);
  },
};

export const themeStore = {
  get() {
    return read(STORAGE_KEYS.theme);
  },
  set(value) {
    write(STORAGE_KEYS.theme, value);
  },
};
