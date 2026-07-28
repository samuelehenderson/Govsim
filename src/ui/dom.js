/**
 * Minimal DOM helpers.
 *
 * No framework. The state is a plain object, views are functions that return
 * elements, and a change re-renders the active view. At this scale that is
 * simpler to read and debug than any abstraction over it, and it keeps the game
 * a set of static files that run by opening index.html.
 */

/**
 * Hyperscript. `h('div.card', { onclick }, child, child)`.
 * The tag string supports `.class` and `#id` suffixes.
 */
export function h(spec, props, ...children) {
  const [tagAndId, ...classes] = String(spec).split('.');
  const [tag, id] = tagAndId.split('#');
  const el = document.createElement(tag || 'div');
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');

  if (props && (typeof props !== 'object' || Array.isArray(props) || props instanceof Node)) {
    children.unshift(props);
    props = null;
  }

  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = `${el.className} ${value}`.trim();
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key in el && key !== 'list' && typeof value !== 'object') el[key] = value;
    else el.setAttribute(key, value);
  }

  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === true) continue;
    el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function mount(container, ...children) {
  clear(container);
  append(container, children);
  return container;
}

/** An inline "what is this?" marker with a hover/focus explanation. */
export function info(text) {
  if (!text) return null;
  return h('button.info', { type: 'button', 'aria-label': 'Explanation', title: text, onclick: (e) => e.stopPropagation() }, '?');
}

/** A labelled section heading with optional explanatory text. */
export function sectionTitle(title, help) {
  return h('div.section-head', h('h2', title), help ? h('p.section-help', help) : null);
}

/** Coloured pill for good/bad/neutral states. */
export function pill(text, tone = 'neutral') {
  return h(`span.pill.pill-${tone}`, text);
}

/** A labelled slider with a live value readout. */
export function slider({ label, min, max, step, value, format, onInput, onChange, help, disabled }) {
  const readout = h('span.slider-value', format ? format(value) : String(value));
  const input = h('input.slider', {
    type: 'range',
    min,
    max,
    step,
    value,
    disabled,
    oninput: (e) => {
      const v = Number(e.target.value);
      readout.textContent = format ? format(v) : String(v);
      onInput?.(v);
    },
    onchange: (e) => onChange?.(Number(e.target.value)),
  });
  return h(
    'div.slider-row',
    h('div.slider-label', h('span', label), help ? info(help) : null, readout),
    input
  );
}

/** Simple horizontal bar, value normalised 0..1. */
export function bar(fraction, tone = 'neutral') {
  const pctWidth = Math.max(0, Math.min(1, fraction)) * 100;
  return h('div.bar', h(`div.bar-fill.bar-${tone}`, { style: { width: `${pctWidth}%` } }));
}

/** A diverging bar for values that can be positive or negative. */
export function divergingBar(value, scale) {
  const magnitude = Math.min(1, Math.abs(value) / scale) * 50;
  const positive = value >= 0;
  return h(
    'div.dbar',
    h('div.dbar-axis'),
    h(`div.dbar-fill.${positive ? 'pos' : 'neg'}`, {
      style: positive ? { left: '50%', width: `${magnitude}%` } : { right: '50%', width: `${magnitude}%` },
    })
  );
}

export function table(headers, rows, opts = {}) {
  return h(
    'div.table-wrap',
    h(
      'table',
      { class: opts.class },
      h('thead', h('tr', headers.map((head) => h('th', { class: head?.align ? `align-${head.align}` : null }, head?.label ?? head)))),
      h('tbody', rows)
    )
  );
}

/** Focus trap-free lightweight modal. Returns a close function. */
export function modal(content, { onClose, wide = false, dismissable = true } = {}) {
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && dismissable) close();
  };
  const panel = h(`div.modal${wide ? '.modal-wide' : ''}`, { role: 'dialog', 'aria-modal': 'true' }, content(close));
  const overlay = h(
    'div.overlay',
    {
      onclick: (e) => {
        if (dismissable && e.target === overlay) close();
      },
    },
    panel
  );
  document.body.appendChild(overlay);
  document.addEventListener('keydown', onKey);
  panel.querySelector('button, [tabindex]')?.focus();
  return close;
}

/** Transient message at the bottom of the screen. */
export function toast(message, tone = 'neutral') {
  const existing = document.querySelector('.toast-stack') || document.body.appendChild(h('div.toast-stack'));
  const node = h(`div.toast.toast-${tone}`, message);
  existing.appendChild(node);
  setTimeout(() => node.classList.add('toast-out'), 3200);
  setTimeout(() => node.remove(), 3700);
}
