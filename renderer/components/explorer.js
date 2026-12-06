import { el } from '../core/util.js';
import { t } from '../core/i18n.js';

/**
 * Opening explorer card (Lichess masters / Lichess players database).
 * Requires a logged-in Lichess account.
 */
export class ExplorerPanel {
  constructor(ctx, { onPick }) {
    this.ctx = ctx;
    this.onPick = onPick;
    this.cache = new Map();
    this.token = 0;
    this.fen = null;
    this.enabled = false;
    this.db = 'masters';

    this.toggle = el('input', { type: 'checkbox', onchange: () => this.setEnabled(this.toggle.checked) });
    this.dbSelect = el(
      'select',
      { className: 'field', style: 'width:auto;padding:3px 6px', onchange: () => { this.db = this.dbSelect.value; this.refresh(); } },
      el('option', { value: 'masters' }, t('Maestros')),
      el('option', { value: 'lichess' }, 'Lichess 2000+')
    );
    this.body = el('div', { className: 'moves', style: 'display:none;max-height:210px' });
    this.root = el(
      'div',
      { style: 'display:flex;flex-direction:column;gap:6px' },
      el(
        'div',
        { className: 'row', style: 'justify-content:space-between' },
        el('label', { className: 'switch-row' }, this.toggle, el('span', { className: 'track' }), t('Base de datos')),
        this.dbSelect
      ),
      this.body
    );
    ctx.lichess.on('account', () => this.refresh());
  }

  setEnabled(value) {
    this.enabled = value;
    this.body.style.display = value ? '' : 'none';
    this.refresh();
  }

  /** Call whenever the displayed position changes. */
  update(fen) {
    this.fen = fen;
    this.refresh();
  }

  async refresh() {
    if (!this.enabled || !this.fen) return;
    const { lichess } = this.ctx;
    if (!lichess.loggedIn) {
      this.renderMessage(t('Inicia sesión con Lichess en ⚙ Configuración para ver la base de datos.'));
      return;
    }
    const fen = this.fen;
    const key = `${this.db}|${fen}`;
    const token = (this.token += 1);
    let data = this.cache.get(key);
    if (!data) {
      this.renderMessage(t('Cargando…'));
      data = await lichess.explorer(this.db, fen);
      if (data.ok) this.cache.set(key, data);
    }
    if (token !== this.token) return;
    if (!data.ok) {
      this.renderMessage(data.error === 'login' ? t('Sesión de Lichess no válida.') : t('No disponible ({error}).', { error: data.error }));
      return;
    }
    this.render(data);
  }

  renderMessage(text) {
    this.body.innerHTML = '';
    this.body.append(el('div', { className: 'muted', style: 'padding:8px 10px;font-size:12.5px' }, text));
  }

  render(data) {
    this.body.innerHTML = '';
    const total = data.white + data.draws + data.black;
    if (data.moves.length === 0) {
      this.renderMessage(t('Posición sin partidas en la base de datos.'));
      return;
    }
    for (const move of data.moves) {
      const games = move.white + move.draws + move.black;
      const pct = (n) => (games === 0 ? 0 : Math.round((n / games) * 100));
      const bar = el(
        'div',
        { className: 'exp-bar' },
        el('span', { className: 'exp-w', style: `width:${pct(move.white)}%` }, `${pct(move.white)}%`),
        el('span', { className: 'exp-d', style: `width:${pct(move.draws)}%` }, pct(move.draws) >= 12 ? `${pct(move.draws)}%` : ''),
        el('span', { className: 'exp-b', style: `width:${pct(move.black)}%` }, `${pct(move.black)}%`)
      );
      this.body.append(
        el(
          'div',
          {
            className: 'exp-row',
            title: move.averageRating ? t('Elo medio {n}', { n: move.averageRating }) : '',
            onclick: () => this.onPick(move.san, move.uci),
          },
          el('b', {}, move.san),
          el('span', { className: 'muted' }, games >= 1000 ? `${(games / 1000).toFixed(1)}k` : String(games)),
          bar
        )
      );
    }
    this.body.append(el('div', { className: 'muted', style: 'padding:4px 10px;font-size:11px' }, t('{n} partidas en esta posición', { n: total })));
  }
}
