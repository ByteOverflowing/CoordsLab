import { t } from './i18n.js';

/** Tiny DOM builder: el('div', { className: 'x', onclick }, child, 'text'). */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * Scrolls only the nearest scrollable container so `node` is visible. Unlike Element.scrollIntoView it never
 * scrolls the page itself (body is overflow:hidden but can still be scrolled by script, which shifts the whole UI).
 */
export function scrollWithin(node) {
  for (let box = node.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight || !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) continue;
    const rect = node.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    if (rect.top < view.top) box.scrollTop += rect.top - view.top;
    else if (rect.bottom > view.bottom) box.scrollTop += rect.bottom - view.bottom;
    return;
  }
}

export function uid() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** In-page text prompt (Electron does not support window.prompt). Resolves null on cancel. */
export function askText(title, initial = '') {
  return new Promise((resolve) => {
    const input = el('input', { className: 'field', value: initial });
    const close = (value) => {
      overlay.remove();
      resolve(value);
    };
    const overlay = el(
      'div',
      { className: 'modal-overlay' },
      el(
        'div',
        { className: 'modal card' },
        el('h3', {}, title),
        input,
        el(
          'div',
          { className: 'row', style: 'justify-content:flex-end' },
          el('button', { className: 'btn', onclick: () => close(null) }, t('Cancelar')),
          el('button', { className: 'btn primary', onclick: () => close(input.value.trim() || null) }, t('Aceptar'))
        )
      )
    );
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') close(input.value.trim() || null);
      if (event.key === 'Escape') close(null);
    });
    document.body.append(overlay);
    input.focus();
    input.select();
  });
}

/** Modal asking for a repertoire name and colour. Resolves { name, color } or null. */
export function askRepertoire() {
  return new Promise((resolve) => {
    const input = el('input', { className: 'field', placeholder: t('Nombre del repertorio') });
    const colorSelect = el(
      'select',
      { className: 'field' },
      el('option', { value: 'white' }, t('♔ Juego con blancas')),
      el('option', { value: 'black' }, t('♚ Juego con negras'))
    );
    const finish = (accepted) => {
      overlay.remove();
      const name = input.value.trim();
      resolve(accepted && name ? { name, color: colorSelect.value } : null);
    };
    const overlay = el(
      'div',
      { className: 'modal-overlay' },
      el(
        'div',
        { className: 'modal card' },
        el('h3', {}, t('Nuevo repertorio')),
        input,
        colorSelect,
        el(
          'div',
          { className: 'row', style: 'justify-content:flex-end' },
          el('button', { className: 'btn', onclick: () => finish(false) }, t('Cancelar')),
          el('button', { className: 'btn primary', onclick: () => finish(true) }, t('Crear'))
        )
      )
    );
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
    document.body.append(overlay);
    input.focus();
  });
}

/** Shows a small context menu at (x, y). items: [{ label, onClick }]. */
export function showContextMenu(x, y, items) {
  document.querySelector('.ctx-menu')?.remove();
  const menu = el(
    'div',
    { className: 'ctx-menu', style: `left:${x}px;top:${y}px` },
    items.map((item) =>
      el(
        'div',
        {
          className: 'ctx-item',
          onclick: () => {
            menu.remove();
            window.removeEventListener('pointerdown', close, true);
            item.onClick();
          },
        },
        item.label
      )
    )
  );
  document.body.append(menu);
  const close = (event) => {
    if (event.target instanceof Node && menu.contains(event.target)) return;
    menu.remove();
    window.removeEventListener('pointerdown', close, true);
  };
  setTimeout(() => window.addEventListener('pointerdown', close, true), 0);
}

/** Anonymous head-and-shoulders silhouette, used where a player has no photo. */
export function anonymousAvatar() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'currentColor');
  const head = document.createElementNS(ns, 'circle');
  head.setAttribute('cx', '12');
  head.setAttribute('cy', '9');
  head.setAttribute('r', '4.2');
  const body = document.createElementNS(ns, 'path');
  body.setAttribute('d', 'M3.5 21.5c0-4.6 3.8-7.4 8.5-7.4s8.5 2.8 8.5 7.4z');
  svg.append(head, body);
  return svg;
}
