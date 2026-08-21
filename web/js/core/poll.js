// Hoi lai may chu cho den khi xong. Giai ma audio mat tu vai giay den vai phut
// nen khoang cho gian dan ra thay vi ban lien tuc moi giay.

import { POLL } from './config.js';

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      },
      { once: true },
    );
  });

/** Tab bi an thi dung hoi - khong ai nhin, va trinh duyet cung bop timer lai. */
function whenVisible(signal) {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onVisible = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', onVisible);
      resolve();
    };
    document.addEventListener('visibilitychange', onVisible);
    signal?.addEventListener(
      'abort',
      () => {
        document.removeEventListener('visibilitychange', onVisible);
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      },
      { once: true },
    );
  });
}

/**
 * @param {() => Promise<any>} fetchOnce
 * @param {{isDone: (value) => boolean, onTick?: (value) => void, signal?: AbortSignal}} options
 */
export async function pollUntil(fetchOnce, { isDone, onTick, signal, maxAttempts = 400 } = {}) {
  let wait = POLL.startMs;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });

    const value = await fetchOnce();
    onTick?.(value);
    if (isDone(value)) return value;

    await sleep(wait, signal);
    await whenVisible(signal);
    wait = Math.min(POLL.maxMs, Math.round(wait * POLL.factor));
  }

  throw new Error('Qua thoi gian cho xu ly.');
}
