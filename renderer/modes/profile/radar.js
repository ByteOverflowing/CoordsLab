const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = { width: 400, height: 310 };
const CENTER = { x: SIZE.width / 2, y: 150 };
const RADIUS = 105;
const LABEL_RADIUS = RADIUS + 26;
const RINGS = [25, 50, 75, 100];

function svg(tag, attributes = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== null) node.textContent = text;
  return node;
}

/** Point of axis `index` (of `count`, first one pointing up) at `value` percent of the radius. */
function point(index, count, value, radius = RADIUS) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  const distance = (radius * value) / 100;
  return { x: CENTER.x + distance * Math.cos(angle), y: CENTER.y + distance * Math.sin(angle), angle };
}

const polygon = (values, className) =>
  svg('polygon', { class: className, points: values.map((value, i) => { const p = point(i, values.length, value ?? 0); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ') });

/**
 * Radar chart as an SVG element. `axes` is a list of `{ label, value }` (value null = no data);
 * `previous` is an optional list of values drawn as a dashed outline for comparison.
 */
export function buildRadar({ axes, previous = null }) {
  const count = axes.length;
  const root = svg('svg', { viewBox: `0 0 ${SIZE.width} ${SIZE.height}`, class: 'radar', role: 'img' });
  root.append(svg('title', {}, 'Gráfico de fortalezas por área'));

  for (const ring of RINGS) root.append(polygon(Array(count).fill(ring), 'radar-ring'));
  axes.forEach((_, i) => {
    const end = point(i, count, 100);
    root.append(svg('line', { class: 'radar-axis', x1: CENTER.x, y1: CENTER.y, x2: end.x.toFixed(1), y2: end.y.toFixed(1) }));
  });

  if (previous) root.append(polygon(previous, 'radar-previous'));
  root.append(polygon(axes.map((axis) => axis.value), 'radar-shape'));

  axes.forEach((axis, i) => {
    if (axis.value !== null) {
      const p = point(i, count, axis.value);
      root.append(svg('circle', { class: 'radar-dot', cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: 4 }));
    }
    const label = point(i, count, 100, LABEL_RADIUS);
    const horizontal = Math.cos(label.angle);
    const anchor = Math.abs(horizontal) < 0.2 ? 'middle' : horizontal > 0 ? 'start' : 'end';
    const text = svg('text', { class: `radar-label${axis.value === null ? ' empty' : ''}`, x: label.x.toFixed(1), y: label.y.toFixed(1), 'text-anchor': anchor });
    text.append(svg('tspan', { x: label.x.toFixed(1), dy: '0' }, axis.label));
    text.append(svg('tspan', { x: label.x.toFixed(1), dy: '1.25em', class: 'radar-value' }, axis.value === null ? 'sin datos' : String(Math.round(axis.value))));
    root.append(text);
  });
  return root;
}
