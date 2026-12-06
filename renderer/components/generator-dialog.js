import { el } from '../core/util.js';
import { OPENINGS, eloRangeLabel } from '../lib/openings.js';
import { SIZES, STYLES } from '../lib/repertoire-generator.js';

const SPEED_OPTIONS = [
  ['rapid', 'Rápidas'],
  ['blitz', 'Blitz'],
  ['classical', 'Clásicas'],
  ['bullet', 'Bullet'],
  ['rapid,classical', 'Rápidas y clásicas'],
];
const SIZE_TIME = { small: '≈ 2 min', medium: '≈ 5 min', large: '≈ 12 min' };

/**
 * Wizard that asks how to generate a repertoire. Resolves with the chosen options or null:
 * { start: 'current' | 'opening' | 'scratch', opening, name, color, source, elo, speeds, size, style }
 */
export function askGenerator({ repertoire, pathLabel, defaultElo, loggedIn }) {
  return new Promise((resolve) => {
    const hasCurrent = !!repertoire;
    const radios = {};
    const radio = (value, title, detail, extra = null) => {
      radios[value] = el('input', { type: 'radio', name: 'gen-start', value, checked: value === (hasCurrent ? 'current' : 'opening'), disabled: value === 'current' && !hasCurrent, onchange: refresh });
      return el(
        'label',
        { className: 'gen-option' },
        radios[value],
        el('div', { className: 'gen-option-body' }, el('b', {}, title), el('div', { className: 'muted', style: 'font-size:12px' }, detail), extra)
      );
    };

    const openingSelect = el('select', { className: 'field' });
    for (const [label, color] of [['Con blancas', 'white'], ['Con negras', 'black']]) {
      const group = el('optgroup', { label });
      OPENINGS.forEach((opening, index) => {
        if (opening.color === color) group.append(el('option', { value: index }, opening.name));
      });
      openingSelect.append(group);
    }
    const scratchColor = el(
      'select',
      { className: 'field' },
      el('option', { value: 'white' }, '♔ Juego con blancas'),
      el('option', { value: 'black' }, '♚ Juego con negras')
    );
    const nameInput = el('input', { className: 'field', placeholder: 'Nombre del repertorio' });
    const sourceSelect = el(
      'select',
      { className: 'field', onchange: refresh },
      el('option', { value: 'lichess' }, 'Jugadores de Lichess (por nivel)'),
      el('option', { value: 'masters' }, 'Maestros')
    );
    const eloInput = el('input', { className: 'field', type: 'number', min: '400', max: '3000', value: String(defaultElo), oninput: refresh });
    const eloRange = el('div', { className: 'muted', style: 'font-size:12px' });
    const speedSelect = el('select', { className: 'field' }, SPEED_OPTIONS.map(([value, label]) => el('option', { value }, label)));
    const styleSelect = el('select', { className: 'field' }, Object.entries(STYLES).map(([value, style]) => el('option', { value, selected: value === 'balanced' }, `Estilo: ${style.label.toLowerCase()}`)));
    const sizeSelect = el('select', { className: 'field' }, Object.entries(SIZES).map(([value, size]) => el('option', { value, selected: value === 'medium' }, `Tamaño: ${size.label.toLowerCase()} (${SIZE_TIME[value]})`)));

    const currentBlock = radio('current', repertoire ? `Desde la posición actual de «${repertoire.name}»` : 'Desde la posición actual', repertoire ? `Posición: ${pathLabel || 'inicial'}. Solo se añade lo que falte.` : 'Primero crea o elige un repertorio.');
    const openingBlock = radio('opening', 'Elegir una apertura', 'Se crea un repertorio nuevo a partir de esa apertura.', openingSelect);
    const scratchBlock = radio('scratch', 'Desde cero', 'Con blancas elige tus primeras jugadas; con negras cubre las primeras jugadas más comunes del rival.', scratchColor);
    const nameRow = el('div', {}, nameInput);
    const levelBox = el('div', { className: 'gen-level' }, eloInput, eloRange, speedSelect);
    const warning = el('div', { className: 'feedback bad', style: loggedIn ? 'display:none' : '' }, 'Para consultar la base de datos de Lichess necesitas iniciar sesión (⚙).');

    function selectedStart() {
      return Object.keys(radios).find((key) => radios[key].checked);
    }
    function refresh() {
      const start = selectedStart();
      nameRow.style.display = start === 'current' ? 'none' : '';
      openingSelect.style.display = start === 'opening' ? '' : 'none';
      scratchColor.style.display = start === 'scratch' ? '' : 'none';
      levelBox.style.display = sourceSelect.value === 'lichess' ? '' : 'none';
      const elo = Number(eloInput.value) || defaultElo;
      eloRange.textContent = `Nivel de los jugadores consultados: ${eloRangeLabel(elo)}. Por defecto es tu Elo de la cuenta; cámbialo para preparar a otra persona.`;
      if (start === 'opening') nameInput.placeholder = `${OPENINGS[Number(openingSelect.value)].name} (generado)`;
      else if (start === 'scratch') nameInput.placeholder = 'Repertorio generado';
    }
    openingSelect.addEventListener('change', refresh);

    const finish = (accepted) => {
      overlay.remove();
      if (!accepted) return resolve(null);
      const start = selectedStart();
      const opening = OPENINGS[Number(openingSelect.value)];
      const color = start === 'current' ? repertoire.color : start === 'opening' ? opening.color : scratchColor.value;
      const name = nameInput.value.trim() || (start === 'opening' ? `${opening.name} (generado)` : 'Repertorio generado');
      resolve({
        start,
        opening,
        name: start === 'current' ? repertoire.name : name,
        color,
        source: sourceSelect.value,
        elo: Number(eloInput.value) || defaultElo,
        speeds: speedSelect.value,
        size: sizeSelect.value,
        style: styleSelect.value,
      });
    };

    const overlay = el(
      'div',
      { className: 'modal-overlay' },
      el(
        'div',
        { className: 'modal card gen-dialog' },
        el('h3', {}, '✨ Generar repertorio'),
        el('div', { className: 'muted', style: 'font-size:12px' }, 'La base de datos propone qué se juega y qué funciona; Stockfish descarta las jugadas dudosas.'),
        currentBlock,
        openingBlock,
        scratchBlock,
        nameRow,
        sourceSelect,
        levelBox,
        styleSelect,
        sizeSelect,
        warning,
        el(
          'div',
          { className: 'row', style: 'justify-content:flex-end' },
          el('button', { className: 'btn', onclick: () => finish(false) }, 'Cancelar'),
          el('button', { className: 'btn primary', onclick: () => finish(true) }, 'Generar')
        )
      )
    );
    document.body.append(overlay);
    refresh();
  });
}

/** Modal with the generation progress. Returns `{ update({ nodes, maxNodes }), close() }`. */
export function openGeneratorProgress({ onCancel }) {
  const text = el('div', {}, 'Consultando la base de datos…');
  const bar = el('div');
  const overlay = el(
    'div',
    { className: 'modal-overlay' },
    el(
      'div',
      { className: 'modal card' },
      el('h3', {}, 'Generando repertorio…'),
      text,
      el('div', { className: 'progress' }, bar),
      el('div', { className: 'muted', style: 'font-size:12px' }, 'Depende de la velocidad de Lichess. Si cancelas, se conserva lo ya generado.'),
      el('div', { className: 'row', style: 'justify-content:flex-end' }, el('button', { className: 'btn', onclick: onCancel }, 'Cancelar'))
    )
  );
  document.body.append(overlay);
  return {
    update({ nodes, maxNodes }) {
      text.textContent = `Jugadas añadidas: ${nodes} de ${maxNodes} como máximo`;
      bar.style.width = `${Math.min(100, (nodes / maxNodes) * 100)}%`;
    },
    close: () => overlay.remove(),
  };
}
