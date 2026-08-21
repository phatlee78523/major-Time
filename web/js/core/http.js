// Tang duy nhat biet ve fetch, token va hinh dang loi cua FastAPI.
// Tang tren chi thay du lieu sach hoac mot ApiError.

import { API_BASE } from './config.js';
import { bus, EVENTS } from './events.js';
import { tokens } from './storage.js';

export class ApiError extends Error {
  constructor(status, message, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }

  get isAuth() {
    return this.status === 401 || this.status === 403;
  }
}

/** FastAPI tra loi theo 3 kieu khac nhau - gop lai thanh mot cau doc duoc. */
function messageFrom(payload, status) {
  const detail = payload?.detail;

  if (typeof detail === 'string') return detail;

  // Loi validate 422: [{loc: ['body','email'], msg: '...'}]
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .join('; ');
  }

  if (status === 0) return 'Khong ket noi duoc may chu. Kiem tra mang roi thu lai.';
  return `Loi may chu (HTTP ${status}).`;
}

function buildUrl(path, query) {
  const url = new URL(API_BASE + path, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    url.searchParams.set(key, value);
  }
  return url.toString();
}

// --- Lam moi token kieu "single-flight" ---
// 5 request cung dinh 401 mot luc chi duoc phep goi /refresh dung mot lan;
// bon con lai cho chung ket qua do. Neu khong, ca 5 cung goi refresh, 4 cai
// sau dung refresh token da bi xoay vong va lam nguoi dung bi dang xuat oan.
let refreshInFlight = null;

async function performRefresh() {
  const refreshToken = tokens.refresh;
  if (!refreshToken) throw new ApiError(401, 'Phien dang nhap da het han.');

  const res = await fetch(buildUrl('/api/auth/refresh'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!res.ok) {
    tokens.clear();
    bus.emit(EVENTS.sessionExpired);
    throw new ApiError(res.status, 'Phien dang nhap da het han. Vui long dang nhap lai.');
  }

  const pair = await res.json();
  tokens.set(pair);
  return pair.access_token;
}

function refreshOnce() {
  refreshInFlight ??= performRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function parseBody(res) {
  if (res.status === 204) return null;
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return await res.text();
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function send(path, options, accessToken) {
  const { method = 'GET', body, form, query, signal, headers = {} } = options;

  const init = { method, signal, headers: { ...headers } };
  if (accessToken) init.headers.Authorization = `Bearer ${accessToken}`;

  if (form) {
    // URLSearchParams / FormData tu dat Content-Type - dat tay se hong boundary.
    init.body = form;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  return fetch(buildUrl(path, query), init);
}

/**
 * @param {string} path
 * @param {{method?, body?, form?, query?, signal?, auth?, headers?}} options
 */
export async function request(path, options = {}) {
  const { auth = true } = options;
  let res;

  try {
    res = await send(path, options, auth ? tokens.access : null);
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, messageFrom(null, 0));
  }

  // Access token het han -> lam moi mot lan roi thu lai dung mot lan.
  if (res.status === 401 && auth && tokens.refresh) {
    let fresh;
    try {
      fresh = await refreshOnce();
    } catch (err) {
      throw err instanceof ApiError ? err : new ApiError(401, 'Phien dang nhap da het han.');
    }
    try {
      res = await send(path, options, fresh);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new ApiError(0, messageFrom(null, 0));
    }
  }

  const payload = await parseBody(res);

  if (!res.ok) {
    if (res.status === 401) {
      tokens.clear();
      bus.emit(EVENTS.sessionExpired);
    }
    throw new ApiError(res.status, messageFrom(payload, res.status), payload);
  }

  return payload;
}

export const http = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  del: (path, options) => request(path, { ...options, method: 'DELETE' }),
  form: (path, form, options) => request(path, { ...options, method: 'POST', form }),
};

/**
 * Tai file len kem tien do. fetch() khong bao duoc tien do gui len nen phai
 * dung XMLHttpRequest o rieng cho nay.
 *
 * @returns {{promise: Promise<any>, abort: () => void}}
 */
export function upload(path, formData, { onProgress } = {}) {
  const xhr = new XMLHttpRequest();

  const promise = new Promise((resolve, reject) => {
    const run = (accessToken, allowRetry) => {
      xhr.open('POST', buildUrl(path));
      if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = async () => {
        let payload = null;
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          /* khong phai JSON */
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload);
          return;
        }

        if (xhr.status === 401 && allowRetry && tokens.refresh) {
          try {
            const fresh = await refreshOnce();
            run(fresh, false); // gui lai dung mot lan voi token moi
            return;
          } catch (err) {
            reject(err);
            return;
          }
        }

        if (xhr.status === 401) {
          tokens.clear();
          bus.emit(EVENTS.sessionExpired);
        }
        reject(new ApiError(xhr.status, messageFrom(payload, xhr.status), payload));
      };

      xhr.onerror = () => reject(new ApiError(0, messageFrom(null, 0)));
      xhr.onabort = () => {
        const err = new Error('Da huy tai len');
        err.name = 'AbortError';
        reject(err);
      };

      xhr.send(formData);
    };

    run(tokens.access, true);
  });

  return { promise, abort: () => xhr.abort() };
}
