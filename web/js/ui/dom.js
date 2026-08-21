// Tang ui: tao DOM.
// Toan bo van ban do nguoi dung nhap deu di qua textContent, khong qua
// innerHTML - ten file hay ban ghi co chua <script> cung chi hien ra nhu chu.

export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;

    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key.includes('-') || key.startsWith('aria')) {
      el.setAttribute(key, value === true ? '' : value);
    } else if (key in el) {
      el[key] = value;
    } else {
      el.setAttribute(key, value);
    }
  }

  append(el, children);
  return el;
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function clear(node) {
  node.replaceChildren();
  return node;
}

export function mount(node, ...children) {
  clear(node);
  append(node, children);
  return node;
}

export function frag(...children) {
  return append(document.createDocumentFragment(), children);
}

/** Bo dau tieng Viet de tim kiem khong phan biet dau. */
export function deaccent(text) {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/** Boi vang tu khoa trong van ban, van an toan vi dung textContent. */
export function highlight(text, term) {
  const value = text ?? '';
  const needle = (term ?? '').trim();
  if (!needle) return document.createTextNode(value);

  const haystack = deaccent(value).toLowerCase();
  const target = deaccent(needle).toLowerCase();
  const out = document.createDocumentFragment();
  let from = 0;

  for (;;) {
    const at = haystack.indexOf(target, from);
    if (at === -1) break;
    if (at > from) out.append(value.slice(from, at));
    out.append(h('mark', null, value.slice(at, at + target.length)));
    from = at + target.length;
  }
  out.append(value.slice(from));
  return out;
}

/** Goi ham sau khi nguoi dung ngung go - tranh ban request moi phim. */
export function debounce(fn, wait = 300) {
  let timer;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function onSubmit(handler) {
  return (event) => {
    event.preventDefault();
    handler(event);
  };
}
