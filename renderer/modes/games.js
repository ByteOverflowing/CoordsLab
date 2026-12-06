import { mainLine, parsePgn } from '../lib/pgn.js';
import { el, uid } from '../core/util.js';
import { t } from '../core/i18n.js';

/** "Partidas" tab: import PGN files / pasted text and pick a game to analyse. */
export class GamesMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.games = [];
  }

  async init() {
    this.games = await this.ctx.store.load('games', []);
    this.build();
  }

  build() {
    this.list = el('div', { style: 'display:flex;flex-direction:column;gap:6px' });
    this.paste = el('textarea', {
      className: 'field',
      placeholder: t('Pega aquí uno o varios PGN…'),
    });
    this.root.append(
      el('h3', {}, t('Importar partidas')),
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn primary', onclick: () => this.importFiles() }, t('Importar archivos PGN'))
      ),
      this.paste,
      el('button', { className: 'btn', onclick: () => this.importPasted() }, t('Añadir PGN pegado')),
      el('h3', {}, t('Mis partidas')),
      this.list
    );
    this.renderList();
  }

  async importFiles() {
    const texts = await window.api.openPgnFiles();
    let added = 0;
    for (const text of texts) added += this.addFromText(text);
    this.afterImport(added);
  }

  importPasted() {
    const added = this.addFromText(this.paste.value);
    if (added > 0) this.paste.value = '';
    this.afterImport(added);
  }

  addFromText(text) {
    const parsed = parsePgn(text);
    for (const game of parsed) {
      this.games.unshift({
        id: uid(),
        headers: game.headers,
        startFen: game.startFen,
        sans: mainLine(game.tree),
      });
    }
    return parsed.length;
  }

  persist() {
    this.ctx.store.save('games', this.games);
    this.renderList();
  }

  /** Adds a finished game (e.g. played in the app) to the list. */
  addGame({ headers, sans, startFen }) {
    const game = { id: uid(), headers, startFen, sans };
    this.games.unshift(game);
    this.persist();
    return game;
  }

  afterImport(added) {
    if (added === 0) return;
    this.ctx.store.save('games', this.games);
    this.renderList();
  }

  renderList() {
    this.list.innerHTML = '';
    if (this.games.length === 0) {
      this.list.append(el('div', { className: 'muted' }, t('Aún no hay partidas. Importa un PGN para empezar.')));
      return;
    }
    for (const game of this.games) {
      const h = game.headers;
      const item = el(
        'div',
        { className: 'game-item', onclick: () => this.open(game) },
        el(
          'div',
          {},
          el('div', {}, `${h.White ?? '?'} vs ${h.Black ?? '?'}`),
          el(
            'div',
            { className: 'meta' },
            `${h.Result ?? '*'} · ${h.Date ?? ''} · ${t('{n} jugadas', { n: game.sans.length })}${game.review ? ` · ✓ ${t('revisada')}` : ''}${h.Event ? ` · ${h.Event}` : ''}`
          )
        ),
        el('span', {
          className: 'del',
          title: t('Eliminar'),
          textContent: '✕',
          onclick: (event) => {
            event.stopPropagation();
            this.games = this.games.filter((g) => g.id !== game.id);
            this.ctx.store.save('games', this.games);
            this.renderList();
          },
        })
      );
      this.list.append(item);
    }
  }

  open(game) {
    this.ctx.modes.analysis.loadGame(game);
    this.ctx.switchTab('analysis');
  }

  activate() {
    this.ctx.cancelAnalysis();
    this.ctx.chess.reset();
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    this.ctx.setEvalBar(null);
    this.ctx.setPlayers({ name: t('Rival') }, { name: t('Tú') });
    this.ctx.board.setInteractive(false);
  }

  deactivate() {
    this.ctx.board.setInteractive(true);
  }
}
