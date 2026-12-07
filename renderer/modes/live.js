import { AnalysisMode } from './analysis.js';
import { parseBroadcastPgn } from '../lib/broadcast.js';
import { PlayersPanel } from './live-players.js';
import { anonymousAvatar, el } from '../core/util.js';
import { locale, t } from '../core/i18n.js';
import { eloNote } from '../lib/elo.js';

const POLL_MS = 4000;

const formatDate = (ms) =>
  ms ? new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const resultLabel = (result) => (result === '1/2-1/2' ? '½-½' : result);

/** Signature used to detect whether a polled game changed since the last snapshot. */
const signature = (game) => `${game.sans.length}|${game.headers.Result}`;

/**
 * "En vivo" tab: Lichess broadcasts (world championship, elite tournaments…). The watched game keeps
 * updating while the viewer browses earlier moves or plays variations on the same board with
 * Stockfish running, and a single click returns to the live position.
 */
export class LiveMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.view = 'list'; // 'list' | 'tour' | 'game'
    this.broadcasts = null;
    this.nextPage = null;
    this.tour = null;
    this.round = null;
    this.games = [];
    this.gameId = null;
    this.timer = 0;
    this.pollToken = 0;
    this.active = false;
    this.error = '';
    this.signatures = new Map();
    this.photos = {};

    this.host = el('div', { className: 'bc-analysis' });
    this.analysis = new AnalysisMode(ctx, this.host);
    this.analysis.onChange = () => this.renderLiveBar();
    this.analysis.onPhoto = (side) => this.showPhoto(this.currentGame(), side);
    this.listView = el('div', { className: 'bc-view' });
    this.tourView = el('div', { className: 'bc-view' });
    this.playerView = el('div', { className: 'bc-view' });
    this.listTab = 'tours';
    this.players = new PlayersPanel(ctx, {
      showPhoto: (info) => this.showPhotoCard(info),
      open: (entry) => this.openPlayer(entry),
    });
    this.gameBar = el('div', { className: 'bc-gamebar' });
    this.liveBar = el('div', { className: 'bc-livebar' });
    this.gameView = el('div', { className: 'bc-view' }, this.gameBar, this.liveBar, this.host);
    this.root.append(this.listView, this.tourView, this.gameView, this.playerView);
    this.showView('list');
  }

  // ---------- mode interface ----------

  async activate() {
    this.active = true;
    this.clockTimer = setInterval(() => {
      if (this.view === 'game') this.analysis.updateClocks();
    }, 250);
    if (this.view === 'game') {
      this.analysis.activate();
      this.startPolling();
    } else {
      this.resetBoard();
      if (this.view === 'tour') this.startPolling();
    }
    if (!this.broadcasts) await this.loadBroadcasts();
  }

  deactivate() {
    this.active = false;
    clearInterval(this.clockTimer);
    this.stopPolling();
    if (this.view === 'game') this.analysis.deactivate();
    this.ctx.setClocks(null, null);
  }

  onEngineReady() {
    if (this.view === 'game') this.analysis.onEngineReady();
  }

  canDrag(square) {
    return this.view === 'game' && this.analysis.canDrag(square);
  }

  onUserMove(from, to, promotion) {
    if (this.view === 'game') this.analysis.onUserMove(from, to, promotion);
  }

  onKey(event) {
    if (this.view !== 'game') return;
    if (event.key.toLowerCase() === 'l') this.backToLive();
    else this.analysis.onKey(event);
  }

  resetBoard() {
    const { ctx } = this;
    ctx.cancelAnalysis();
    ctx.onEngineLines = null;
    ctx.chess.reset();
    ctx.render({ animate: false, lastMove: null });
    ctx.board.setArrows([]);
    ctx.board.setInteractive(false);
    ctx.setEvalBar(null);
    ctx.setClocks(null, null);
    ctx.setPlayers({ name: t('Retransmisión') }, { name: t('Elige una partida') });
  }

  // ---------- views ----------

  showView(name) {
    if (this.active && this.view === 'game' && name !== 'game') this.analysis.deactivate();
    this.view = name;
    this.listView.style.display = name === 'list' ? '' : 'none';
    this.tourView.style.display = name === 'tour' ? '' : 'none';
    this.playerView.style.display = name === 'player' ? '' : 'none';
    this.gameView.style.display = name === 'game' ? '' : 'none';
    if (name === 'game' && this.active) this.analysis.activate();
    else if (this.active && name !== 'game') this.resetBoard();
  }

  async loadBroadcasts() {
    this.error = '';
    this.renderList(true);
    const result = await this.ctx.lichess.broadcastTop(1);
    if (!result.ok) {
      this.error = result.error;
      this.renderList();
      return;
    }
    this.broadcasts = { active: result.data.active, past: result.data.past };
    this.nextPage = result.data.nextPage;
    this.page = 1;
    this.renderList();
  }

  async loadMore() {
    const result = await this.ctx.lichess.broadcastTop(this.nextPage);
    if (!result.ok) {
      this.error = result.error;
    } else {
      this.broadcasts.past.push(...result.data.past);
      this.nextPage = result.data.nextPage;
    }
    this.renderList();
  }

  async search(query) {
    if (!query) {
      this.broadcasts = null;
      await this.loadBroadcasts();
      return;
    }
    this.renderList(true);
    const result = await this.ctx.lichess.broadcastSearch(query);
    if (!result.ok) this.error = result.error;
    else {
      this.error = '';
      this.broadcasts = { active: [], past: result.data, searched: query };
      this.nextPage = null;
    }
    this.renderList();
  }

  /** Tournaments | Rankings | Players switch shown above the list. */
  listTabs() {
    const tab = (key, label) =>
      el(
        'button',
        {
          className: `bc-tab${this.listTab === key ? ' active' : ''}`,
          onclick: () => {
            this.listTab = key;
            this.renderList();
          },
        },
        label
      );
    return el('div', { className: 'bc-tabs' }, tab('tours', t('Torneos')), tab('rankings', t('Clasificaciones')), tab('players', t('Jugadores')));
  }

  openPlayer(entry) {
    this.showView('player');
    this.players.renderProfile(this.playerView, entry, () => this.showView('list'));
  }

  renderList(loading = false) {
    if (this.listTab !== 'tours') {
      const host = el('div', { className: 'bc-view' });
      this.listView.replaceChildren(this.listTabs(), host);
      if (this.listTab === 'rankings') this.players.renderRankings(host);
      else this.players.renderSearch(host);
      return;
    }
    const searchInput = el('input', {
      className: 'field',
      placeholder: t('Buscar torneo (p. ej. Candidatos)…'),
      value: this.broadcasts?.searched ?? '',
      onkeydown: (event) => {
        if (event.key === 'Enter') this.search(event.target.value.trim());
        event.stopPropagation();
      },
    });
    const children = [
      this.listTabs(),
      el(
        'div',
        { className: 'bc-search' },
        searchInput,
        el('button', { className: 'btn', title: t('Actualizar'), onclick: () => this.search('') }, '↻')
      ),
    ];
    if (loading) children.push(el('div', { className: 'muted' }, t('Cargando retransmisiones…')));
    if (this.error) {
      children.push(
        el('div', { className: 'bc-error' }, t('No se pudo cargar: {error}', { error: this.error })),
        el('button', { className: 'btn', onclick: () => this.loadBroadcasts() }, t('Reintentar'))
      );
    }
    if (this.broadcasts) {
      const { active, past } = this.broadcasts;
      const live = [...active].sort((a, b) => b.tier - a.tier);
      if (live.length > 0) {
        children.push(el('h3', {}, t('En directo')), ...live.map((card) => this.card(card)));
      }
      if (past.length > 0) {
        children.push(
          el('h3', {}, this.broadcasts.searched ? t('Resultados para «{q}»', { q: this.broadcasts.searched }) : t('Anteriores')),
          ...past.map((card) => this.card(card))
        );
        if (this.nextPage) {
          children.push(el('button', { className: 'btn', onclick: () => this.loadMore() }, t('Cargar más')));
        }
      }
      if (live.length + past.length === 0 && !loading) {
        children.push(el('div', { className: 'muted' }, t('No hay retransmisiones.')));
      }
    }
    this.listView.replaceChildren(...children);
  }

  card(card) {
    const ongoing = card.round?.ongoing;
    const meta = [card.round?.name, card.location, card.players].filter(Boolean).join(' · ');
    return el(
      'div',
      { className: `game-item bc-card${ongoing ? ' is-live' : ''}`, onclick: () => this.openTour(card) },
      el(
        'div',
        { className: 'bc-card-main' },
        el('div', { className: 'bc-card-title' }, card.name),
        el('div', { className: 'meta' }, meta)
      ),
      ongoing
        ? el('span', { className: 'bc-live-tag' }, t('EN VIVO'))
        : el('span', { className: 'meta' }, formatDate(card.dates?.[0]))
    );
  }

  // ---------- tournament ----------

  async openTour(card) {
    this.tour = { id: card.tourId, name: card.name, rounds: [] };
    this.round = null;
    this.games = [];
    this.error = '';
    this.showView('tour');
    this.renderTour(true);
    const result = await this.ctx.lichess.broadcastTour(card.tourId);
    if (!result.ok) {
      this.error = result.error;
      this.renderTour();
      return;
    }
    this.tour.rounds = result.data.rounds;
    const rounds = this.tour.rounds;
    const wanted = card.round?.id ?? result.data.defaultRoundId;
    const pick =
      rounds.find((r) => r.id === wanted) ?? rounds.find((r) => r.ongoing) ?? rounds[rounds.length - 1] ?? null;
    if (pick) await this.selectRound(pick);
    else this.renderTour();
  }

  /** Player photos of a round (published by the organisers for some players only). */
  async loadPhotos(round) {
    const result = await this.ctx.lichess.broadcastRound(round.id);
    if (!result.ok || round !== this.round) return;
    this.photos = { ...this.photos, ...result.data.photos };
    this.attachPhotos(this.games);
    if (this.view === 'tour') this.renderTour();
  }

  attachPhotos(games) {
    for (const game of games) {
      const pick = (side) => this.photos[game.headers[`${side}FideId`]] ?? null;
      game.photos = { White: pick('White')?.small ?? null, Black: pick('Black')?.small ?? null };
      game.photosLarge = {
        White: pick('White')?.medium ?? pick('White')?.small ?? null,
        Black: pick('Black')?.medium ?? pick('Black')?.small ?? null,
      };
      game.photoCredits = { White: pick('White')?.credit ?? '', Black: pick('Black')?.credit ?? '' };
    }
  }

  async selectRound(round) {
    this.round = round;
    this.games = [];
    this.error = '';
    this.renderTour(true);
    this.loadPhotos(round);
    await this.poll();
    this.startPolling();
  }

  renderTour(loading = false) {
    const select = el(
      'select',
      {
        className: 'field',
        onchange: (event) => {
          const round = this.tour.rounds.find((r) => r.id === event.target.value);
          if (round) this.selectRound(round);
        },
      },
      ...this.tour.rounds.map((r) =>
        el('option', { value: r.id, selected: r.id === this.round?.id }, `${r.ongoing ? '● ' : ''}${r.name}`)
      )
    );
    const children = [
      el(
        'div',
        { className: 'bc-head' },
        el(
          'button',
          {
            className: 'btn',
            onclick: () => {
              this.stopPolling();
              this.showView('list');
            },
          },
          t('← Torneos')
        ),
        el('div', { className: 'bc-title' }, this.tour.name)
      ),
      this.tour.rounds.length > 0 ? select : null,
    ];
    if (loading) children.push(el('div', { className: 'muted' }, t('Cargando partidas…')));
    if (this.error) children.push(el('div', { className: 'bc-error' }, t('No se pudo cargar: {error}', { error: this.error })));
    if (!loading && !this.error && this.round && this.games.length === 0) {
      children.push(
        el('div', { className: 'muted' }, t('Aún no hay partidas en {round}. Empieza {date}.', { round: this.round.name, date: formatDate(this.round.startsAt) }))
      );
    }
    children.push(...this.games.map((game) => this.gameRow(game)));
    this.tourView.replaceChildren(...children.filter(Boolean));
  }

  /** Round photo, or an anonymous silhouette of the same size when there is none (or it fails to load). */
  avatar(game, side, className = 'bc-avatar') {
    const placeholder = () => el('span', { className: `${className} anon` }, anonymousAvatar());
    const src = game.photos?.[side];
    if (!src) return placeholder();
    const img = el('img', {
      className: `${className} zoomable`,
      src,
      alt: '',
      title: game.photoCredits?.[side] ?? '',
      loading: 'lazy',
    });
    img.addEventListener('error', () => img.replaceWith(placeholder()));
    img.addEventListener('click', (event) => {
      event.stopPropagation();
      this.showPhoto(game, side);
    });
    return img;
  }

  /** Larger version of a player's photo (Lichess serves a 500 px one next to the thumbnail). */
  showPhoto(game, side) {
    const h = game?.headers;
    if (!h) return;
    this.showPhotoCard({
      src: game.photosLarge?.[side],
      name: h[side] ?? '?',
      title: h[`${side}Title`],
      elo: h[`${side}Elo`],
      credit: game.photoCredits?.[side],
    });
  }

  showPhotoCard({ src, name, title, elo, credit }) {
    if (!src) return;
    document.querySelector('.bc-photo-overlay')?.remove();
    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    const overlay = el(
      'div',
      { className: 'modal-overlay bc-photo-overlay', onclick: close },
      el(
        'figure',
        { className: 'bc-photo-card' },
        el('img', { src, alt: name }),
        el(
          'figcaption',
          {},
          el('div', { className: 'bc-photo-name' }, title ? el('span', { className: 'utitle' }, title) : null, name),
          elo ? el('div', { className: 'muted' }, elo) : null,
          credit ? el('div', { className: 'muted bc-photo-credit' }, t('Foto: {credit}', { credit })) : null
        )
      )
    );
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
  }

  gameRow(game) {
    const h = game.headers;
    const gainTag = (side) => {
      const note = eloNote(h, side);
      return note ? el('span', { className: `elo-gain ${note.tone}`, title: note.title }, note.text) : null;
    };
    const player = (side) =>
      el(
        'div',
        { className: 'bc-player' },
        this.avatar(game, side),
        h[`${side}Title`] ? el('span', { className: 'utitle' }, h[`${side}Title`]) : null,
        h[side] ?? '?',
        el('span', { className: 'muted' }, h[`${side}Elo`] ? ` ${h[`${side}Elo`]}` : ''),
        gainTag(side)
      );
    const status = game.finished
      ? el('span', { className: 'bc-score' }, resultLabel(h.Result))
      : game.sans.length > 0
        ? el('span', { className: 'bc-live-dot', title: t('En juego') }, '●')
        : el('span', { className: 'meta' }, '—');
    return el(
      'div',
      { className: 'game-item bc-game', onclick: () => this.openGame(game.id) },
      el('div', { className: 'bc-board' }, game.board.split('.')[1] ?? game.board),
      el('div', { className: 'bc-players' }, player('White'), player('Black')),
      el('div', { className: 'bc-status' }, status, el('span', { className: 'meta' }, `${Math.ceil(game.sans.length / 2)}`))
    );
  }

  // ---------- game ----------

  openGame(id) {
    const game = this.games.find((g) => g.id === id);
    if (!game) return;
    this.gameId = id;
    this.signatures.set(id, signature(game));
    this.showView('game');
    this.analysis.engineArrows = this.ctx.settings.liveArrows !== false;
    this.analysis.openLive(game);
    this.renderGameBar();
    this.renderLiveBar();
  }

  /** Result card shown when the watched game ends (like chess.com): both players and the score. */
  showResult(game) {
    document.querySelector('.bc-result-overlay')?.remove();
    const h = game.headers;
    const score = { '1-0': ['1', '0'], '0-1': ['0', '1'], '1/2-1/2': ['½', '½'] }[h.Result] ?? ['', ''];
    const winner = h.Result === '1-0' ? 'White' : h.Result === '0-1' ? 'Black' : null;
    const headline = winner ? (winner === 'White' ? t('Ganan las blancas') : t('Ganan las negras')) : t('Tablas');
    const close = () => overlay.remove();
    const side = (name, index) =>
      el(
        'div',
        { className: `bc-res-player${winner === name ? ' is-winner' : ''}` },
        this.avatar(game, name, 'bc-res-photo'),
        el('div', { className: 'bc-res-name' }, h[`${name}Title`] ? el('span', { className: 'utitle' }, h[`${name}Title`]) : null, h[name] ?? '?'),
        el('div', { className: 'muted' }, h[`${name}Elo`] ?? '', ' ', (() => {
          const note = eloNote(h, name);
          return note ? el('span', { className: `elo-gain ${note.tone}`, title: note.title }, note.text) : null;
        })()),
        el('div', { className: 'bc-res-score' }, score[index])
      );
    const overlay = el(
      'div',
      { className: 'modal-overlay bc-result-overlay', onclick: (event) => event.target === overlay && close() },
      el(
        'div',
        { className: 'modal card bc-result-card' },
        el('div', { className: 'meta' }, h.Event ?? this.tour?.name ?? t('Retransmisión')),
        el('h3', { className: 'bc-res-head' }, headline),
        el('div', { className: 'bc-res-row' }, side('White', 0), el('span', { className: 'bc-res-dash' }, '–'), side('Black', 1)),
        el('div', { className: 'row', style: 'justify-content:center' }, el('button', { className: 'btn primary', onclick: close }, t('Ver la partida')))
      )
    );
    document.body.append(overlay);
  }

  currentGame() {
    return this.games.find((g) => g.id === this.gameId) ?? null;
  }

  backToLive() {
    this.analysis.backToLive();
  }

  renderGameBar() {
    const select = el(
      'select',
      { className: 'field', onchange: (event) => this.switchGame(event.target.value) },
      ...this.games.map((g) =>
        el('option', { value: g.id, selected: g.id === this.gameId }, `${g.board} · ${g.headers.White} – ${g.headers.Black}`)
      )
    );
    this.gameBar.replaceChildren(
      el(
        'button',
        {
          className: 'btn',
          onclick: () => {
            this.showView('tour');
            this.renderTour();
            this.startPolling();
          },
        },
        t('← Partidas')
      ),
      select,
      el('button', { className: 'btn', title: t('Guardar en Partidas'), onclick: () => this.saveGame() }, t('⭳ Guardar'))
    );
  }

  switchGame(id) {
    const game = this.games.find((g) => g.id === id);
    if (!game) return;
    this.gameId = id;
    this.signatures.set(id, signature(game));
    this.analysis.openLive(game);
    this.renderLiveBar();
  }

  saveGame() {
    const game = this.currentGame();
    if (!game) return;
    this.ctx.modes.games.addGame({
      headers: { ...game.headers, Event: game.headers.Event ?? this.tour?.name ?? t('Retransmisión') },
      sans: game.sans,
      startFen: game.startFen,
    });
  }

  /** Switch for the engine's best-move arrow (on by default, remembered in the settings). */
  arrowsToggle() {
    const on = this.ctx.settings.liveArrows !== false;
    return el(
      'label',
      { className: 'bc-switch', title: t('Flecha con la mejor jugada del motor') },
      el('input', {
        type: 'checkbox',
        checked: on,
        onchange: (event) => {
          this.ctx.settings.liveArrows = event.target.checked;
          this.ctx.store.save('settings', this.ctx.settings);
          this.analysis.setEngineArrows(event.target.checked);
        },
      }),
      el('span', { className: 'bc-switch-track' }),
      t('Flechas del motor')
    );
  }

  renderLiveBar() {
    const game = this.currentGame();
    if (!game) {
      this.liveBar.replaceChildren();
      return;
    }
    const a = this.analysis;
    const children = [];
    if (game.finished) {
      children.push(el('span', { className: 'bc-final' }, t('Partida terminada · {result}', { result: resultLabel(game.headers.Result) })));
    } else if (a.atLive) {
      children.push(el('span', { className: 'bc-live-tag' }, t('EN VIVO')), el('span', { className: 'meta' }, t('Siguiendo la última jugada')));
    } else {
      const behind = game.sans.length - (a.diverged ? game.sans.length : a.index);
      children.push(
        el(
          'button',
          { className: 'btn primary bc-back', title: t('Volver a la partida en vivo (L)'), onclick: () => this.backToLive() },
          a.diverged ? t('● Salir de la variante y volver a en vivo') : `${t('● Volver a en vivo')}${behind > 0 ? ` (+${behind})` : ''}`
        )
      );
    }
    if (game.finished && !a.atLive) {
      children.push(el('button', { className: 'btn', onclick: () => this.backToLive() }, t('Ir al final')));
    }
    children.push(this.arrowsToggle());
    this.liveBar.replaceChildren(...children);
  }

  // ---------- polling ----------

  startPolling() {
    this.stopPolling();
    if (!this.active || !this.round) return;
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  stopPolling() {
    clearInterval(this.timer);
    this.timer = 0;
    this.pollToken += 1;
  }

  async poll() {
    const round = this.round;
    if (!round) return;
    const token = this.pollToken;
    const [result, info] = await Promise.all([
      this.ctx.lichess.broadcastPgn(round.id),
      this.view === 'game' ? this.ctx.lichess.broadcastRound(round.id) : null,
    ]);
    if (round !== this.round || token !== this.pollToken) return;
    if (info?.ok) {
      this.photos = { ...this.photos, ...info.data.photos };
      if (this.gameId in info.data.think) this.analysis.setThink(info.data.think[this.gameId]);
    }
    if (!result.ok) {
      this.error = this.games.length === 0 ? result.error : '';
      if (this.view === 'tour') this.renderTour();
      return;
    }
    this.error = '';
    const games = parseBroadcastPgn(result.data);
    this.attachPhotos(games);
    const changed = games.length !== this.games.length || games.some((g) => this.signatures.get(g.id) !== signature(g));
    this.games = games;
    if (this.view === 'tour') {
      for (const g of games) this.signatures.set(g.id, signature(g));
      if (changed) this.renderTour();
    } else if (this.view === 'game') {
      const game = this.currentGame();
      if (game && this.signatures.get(game.id) !== signature(game)) {
        const wasFinished = this.analysis.game?.finished ?? false;
        this.signatures.set(game.id, signature(game));
        this.analysis.applyLive(game);
        this.renderLiveBar();
        if (game.finished && !wasFinished) this.showResult(game);
      }
    }
  }
}
