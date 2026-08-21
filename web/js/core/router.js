// Router chay tren hash. Khong can cau hinh gi phia may chu va hoat dong
// ngay ca khi mo file bang file://.

function compile(pattern) {
  const parts = pattern.split('/').filter(Boolean);
  return {
    pattern,
    parts,
    match(segments) {
      if (segments.length !== parts.length) return null;
      const params = {};
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(segments[i]);
        else if (part !== segments[i]) return null;
      }
      return params;
    },
  };
}

export function currentPath() {
  const raw = window.location.hash.slice(1);
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (window.location.hash === target) return;
  if (replace) window.history.replaceState(null, '', target);
  else window.location.hash = target;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function createRouter({ routes, resolve, notFound }) {
  const compiled = routes.map((route) => ({ ...route, matcher: compile(route.path) }));
  let currentAbort = null;
  let running = false;
  let pendingRerun = false;

  function find(path) {
    const [rawPath, rawQuery = ''] = path.split('?');
    const segments = rawPath.split('/').filter(Boolean);
    for (const route of compiled) {
      const params = route.matcher.match(segments);
      if (params) {
        return { route, params, query: Object.fromEntries(new URLSearchParams(rawQuery)) };
      }
    }
    return null;
  }

  async function run() {
    if (running) {
      // Doi lan chay hien tai xong roi chay lai - tranh hai view ve chong nhau.
      pendingRerun = true;
      return;
    }
    running = true;

    // Huy moi request cua trang truoc: chuyen trang nhanh se khong con canh
    // du lieu cu ve sau va de len trang moi.
    currentAbort?.abort();
    const controller = new AbortController();
    currentAbort = controller;

    try {
      const path = currentPath();
      const found = find(path);
      const redirect = resolve?.(found?.route ?? null, path);
      if (redirect) {
        navigate(redirect, { replace: true });
        return;
      }
      if (!found) {
        notFound?.();
        return;
      }
      await found.route.view({
        params: found.params,
        query: found.query,
        signal: controller.signal,
        route: found.route,
      });
    } catch (err) {
      if (err?.name !== 'AbortError') console.error('[router]', err);
    } finally {
      running = false;
      if (pendingRerun) {
        pendingRerun = false;
        run();
      }
    }
  }

  return {
    start() {
      window.addEventListener('hashchange', run);
      if (!window.location.hash) navigate('/', { replace: true });
      run();
    },
    refresh: run,
    find,
  };
}
