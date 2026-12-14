import { t } from '../core/i18n.js';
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
      const group = el('optgroup', { label: t(label) });
      OPENINGS.forEach((opening, index) => {
        if (opening.color === color) group.append(el('option', { value: index }, opening.name));
      });
      openingSelect.append(group);
    }
    // The side the repertoire is for: the opening's own side by default, but it can be studied from the other one.
    const openingSide = el(
      'select',
      { className: 'field' },
      el('option', { value: 'white' }, t('♔ Punto de vista: blancas')),
      el('option', { value: 'black' }, t('♚ Punto de vista: negras'))
    );
    const openingSideHelp = el('div', { className: 'muted', style: 'font-size:12px' }, t('Juegas ese bando; el generador crea las variantes más comunes del rival (el bando contrario).'));
    const openingExtra = el('div', { style: 'display:flex;flex-direction:column;gap:6px' }, openingSelect, openingSide, openingSideHelp);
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
    const styleSelect = el('select', { className: 'field', onchange: refresh }, Object.entries(STYLES).map(([value, style]) => el('option', { value, selected: value === 'balanced' }, `Estilo: ${style.label.toLowerCase()}`)));
    const STYLE_HELP = {
      solid: 'Sólido: prefiere jugadas que acaban en más tablas y que el motor valora mejor. Menos riesgo, menos partidas decisivas.',
      balanced: 'Equilibrado: reparte el peso a partes iguales entre lo más jugado, lo que más puntúa y la valoración del motor.',
      aggressive: 'Agresivo: prefiere jugadas con pocas tablas (partidas decisivas) y da la mitad de peso al motor. Más complicaciones y algo más de riesgo.',
    };
    const styleHelp = el('div', { className: 'muted', style: 'font-size:12px' });
    const sizeSelect = el('select', { className: 'field' }, Object.entries(SIZES).map(([value, size]) => el('option', { value, selected: value === 'medium' }, `Tamaño: ${size.label.toLowerCase()} (${SIZE_TIME[value]})`)));

    const currentBlock = radio('current', repertoire ? `Desde la posición actual de «${repertoire.name}»` : 'Desde la posición actual', repertoire ? `Posición: ${pathLabel || 'inicial'}. Solo se añade lo que falte.` : 'Primero crea o elige un repertorio.');
    const openingBlock = radio('opening', 'Elegir una apertura', 'Se crea un repertorio nuevo a partir de esa apertura.', openingExtra);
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
      openingExtra.style.display = start === 'opening' ? '' : 'none';
      scratchColor.style.display = start === 'scratch' ? '' : 'none';
      levelBox.style.display = sourceSelect.value === 'lichess' ? '' : 'none';
      const elo = Number(eloInput.value) || defaultElo;
      eloRange.textContent = `Nivel de los jugadores consultados: ${eloRangeLabel(elo)}. Por defecto es tu Elo de la cuenta; cámbialo para preparar a otra persona.`;
      styleHelp.textContent = `${t(STYLE_HELP[styleSelect.value])} ${t('Solo afecta a tus jugadas, y siempre se descarta lo que el motor ve peor que -0,3.')}`;
      if (start === 'opening') nameInput.placeholder = `${OPENINGS[Number(openingSelect.value)].name} (generado)`;
      else if (start === 'scratch') nameInput.placeholder = 'Repertorio generado';
    }
    // Picking another opening resets the side to the one that plays it.
    const syncSideToOpening = () => {
      openingSide.value = OPENINGS[Number(openingSelect.value)].color;
    };
    openingSelect.addEventListener('change', () => {
      syncSideToOpening();
      refresh();
    });
    syncSideToOpening();

    const finish = (accepted) => {
      overlay.remove();
      if (!accepted) return resolve(null);
      const start = selectedStart();
      const opening = OPENINGS[Number(openingSelect.value)];
      const color = start === 'current' ? repertoire.color : start === 'opening' ? openingSide.value : scratchColor.value;
      const name = nameInput.value.trim() || (start === 'opening' ? `${opening.name} (generado${color === opening.color ? '' : `, ${color === 'white' ? 'blancas' : 'negras'}`})` : 'Repertorio generado');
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
        styleHelp,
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

/** Modal with the generation progress. Returns `{ update({ nodes, maxNodes }), wait(info | null), close() }`. */
export function openGeneratorProgress({ onCancel, nodes = 0 }) {
  const text = el('div', {}, nodes > 0 ? t('Continuando desde donde se quedó…') : t('Consultando la base de datos…'));
  const bar = el('div');
  const waiting = el('div', { className: 'feedback bad', style: 'display:none' });
  const overlay = el(
    'div',
    { className: 'modal-overlay' },
    el(
      'div',
      { className: 'modal card' },
      el('h3', {}, t('Generando repertorio…')),
      text,
      el('div', { className: 'progress' }, bar),
      waiting,
      el('div', { className: 'muted', style: 'font-size:12px' }, t('Depende de la velocidad de Lichess. Si cancelas, se conserva lo ya generado.')),
      el('div', { className: 'row', style: 'justify-content:flex-end' }, el('button', { className: 'btn', onclick: onCancel }, t('Cancelar')))
    )
  );
  document.body.append(overlay);
  return {
    update({ nodes: done, maxNodes }) {
      text.textContent = t('Jugadas añadidas: {n} de {max} como máximo', { n: done, max: maxNodes });
      bar.style.width = `${Math.min(100, (done / maxNodes) * 100)}%`;
    },
    /** Shows the countdown while the generator waits out a rate limit or a connection drop; null hides it. */
    wait(info) {
      waiting.style.display = info ? '' : 'none';
      if (!info) return;
      waiting.textContent =
        info.kind === 'rate-limit'
          ? t('Lichess limitó las peticiones. Se reanuda solo en {s} s…', { s: info.seconds })
          : t('Sin conexión con Lichess. Reintentando en {s} s…', { s: info.seconds });
    },
    close: () => overlay.remove(),
  };
}

/** Asks whether to continue a generation that stopped on an error. Resolves true to continue. */
export function askContinueGenerator({ message, nodes }) {
  return new Promise((resolve) => {
    const finish = (value) => {
      overlay.remove();
      resolve(value);
    };
    const overlay = el(
      'div',
      { className: 'modal-overlay' },
      el(
        'div',
        { className: 'modal card' },
        el('h3', {}, t('La generación se detuvo')),
        el('div', { className: 'feedback bad' }, message),
        el('div', { className: 'muted' }, t('Se conservaron {n} jugadas. Puedes continuar desde donde se quedó.', { n: nodes })),
        el(
          'div',
          { className: 'row', style: 'justify-content:flex-end' },
          el('button', { className: 'btn', onclick: () => finish(false) }, t('Terminar aquí')),
          el('button', { className: 'btn primary', onclick: () => finish(true) }, t('Continuar'))
        )
      )
    );
    document.body.append(overlay);
  });
}
