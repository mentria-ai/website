export const fill = (text, vars = {}) => String(text == null ? '' : text).replace(/\{(\w+)\}/g, (all, k) => (vars[k] === undefined || vars[k] === null ? all : String(vars[k])));

export const cap = (text) => { const s = String(text == null ? '' : text); const [c = ''] = s; return c.toLocaleUpperCase((typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || undefined) + s.slice(c.length); };

export const together = (names) => (globalThis.MentriaPlay ? globalThis.MentriaPlay.together(names) : names.join(', '));

export const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [type, fn] of Object.entries(v)) el.addEventListener(type, fn);
    else if (k === 'text') el.textContent = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};

const ICONS = { back: 'M12 4.5 6.5 10l5.5 5.5', camera: 'M2 6.5V4a2 2 0 0 1 2-2h2.5M13.5 2H16a2 2 0 0 1 2 2v2.5M18 13.5V16a2 2 0 0 1-2 2h-2.5M6.5 18H4a2 2 0 0 1-2-2v-2.5M6 10h8' };
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  for (const [k, v] of [['viewBox', '0 0 20 20'], ['class', 'pt-icon'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(k, v);
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
};

export const button = (text, onClick, more = {}) => h('button', { type: 'button', className: `pt-btn${more.main ? ' pt-btn--on' : ''}${more.quiet ? ' pt-btn--quiet' : ''}${more.warn ? ' pt-btn--warn' : ''}${more.icon ? ' pt-btn--icon' : ''}`, on: { click: onClick }, ...more.props }, more.icon ? icon(more.icon) : null, h('span', { text }));
