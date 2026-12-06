import { anonymousAvatar, el } from '../core/util.js';
import { locale, t } from '../core/i18n.js';

const PERFS = [
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rápidas'],
  ['classical', 'Clásicas'],
];

const PERF_LABEL = {
  ultraBullet: 'UltraBullet',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rápidas',
  classical: 'Clásicas',
};

const regionNames = () => {
  try {
    return new Intl.DisplayNames([locale()], { type: 'region' });
  } catch {
    return null;
  }
};

const formatDate = (ms) => (ms ? new Date(ms).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '');

/**
 * Leaderboards, player search and player profiles for the Live tab. FIDE players come with a photo
 * when the organisers published one; Lichess accounts have none, so they get the anonymous avatar.
 */
export class PlayersPanel {
  constructor(ctx, { showPhoto, open }) {
    this.ctx = ctx;
    this.showPhoto = showPhoto;
    this.open = open;
    this.perf = 'blitz';
    this.rankings = new Map();
    this.query = '';
    this.results = null;
    this.status = '';
    this.token = 0;
  }

  title(name, title) {
    return [title ? el('span', { className: 'utitle' }, title) : null, name];
  }

  avatar(photo, className = 'bc-avatar') {
    const placeholder = () => el('span', { className: `${className} anon` }, anonymousAvatar());
    if (!photo?.small) return placeholder();
    const img = el('img', { className, src: photo.small, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.replaceWith(placeholder()));
    return img;
  }

  // ---------- leaderboards ----------

  renderRankings(host) {
    const token = (this.token += 1);
    const draw = () => {
      if (token !== this.token) return;
      const rows = this.rankings.get(this.perf);
      const chips = el(
        'div',
        { className: 'bc-chips' },
        ...PERFS.map(([key, label]) =>
          el(
            'button',
            { className: `bc-chip${key === this.perf ? ' active' : ''}`, onclick: () => { this.perf = key; this.renderRankings(host); } },
            t(label)
          )
        )
      );
      const body = !rows
        ? [el('div', { className: 'muted' }, t('Cargando…'))]
        : rows.error
          ? [el('div', { className: 'bc-error' }, t('No se pudo cargar: {error}', { error: rows.error })), el('button', { className: 'btn', onclick: () => { this.rankings.delete(this.perf); this.renderRankings(host); } }, t('Reintentar'))]
          : rows.map((row, i) =>
              el(
                'div',
                { className: 'game-item bc-game', onclick: () => this.open({ source: 'lichess', id: row.id }) },
                el('div', { className: 'bc-board' }, String(i + 1)),
                el('div', { className: 'bc-players' }, el('div', { className: 'bc-player' }, this.avatar(null), ...this.title(row.username, row.title))),
                el(
                  'div',
                  { className: 'bc-status' },
                  el('span', { className: 'bc-score' }, String(row.rating ?? '')),
                  row.progress ? el('span', { className: row.progress > 0 ? 'bc-up' : 'bc-down' }, `${row.progress > 0 ? '▲' : '▼'} ${Math.abs(row.progress)}`) : null
                )
              )
            );
      host.replaceChildren(el('div', { className: 'muted' }, t('Mejores jugadores de Lichess')), chips, ...body);
    };
    draw();
    if (!this.rankings.has(this.perf)) {
      const perf = this.perf;
      this.ctx.lichess.playersTop(perf).then((result) => {
        this.rankings.set(perf, result.ok ? result.data : { error: result.error });
        if (perf === this.perf) draw();
      });
    }
  }

  // ---------- search ----------

  renderSearch(host) {
    const input = el('input', {
      className: 'field',
      placeholder: t('Nombre del jugador (FIDE o Lichess)…'),
      value: this.query,
      onkeydown: (event) => {
        event.stopPropagation();
        if (event.key === 'Enter') this.search(host, event.target.value.trim());
      },
    });
    const children = [
      el('div', { className: 'bc-search' }, input, el('button', { className: 'btn', onclick: () => this.search(host, input.value.trim()) }, t('Buscar'))),
    ];
    if (this.status) children.push(el('div', { className: 'muted' }, this.status));
    const results = this.results;
    if (results) {
      if (results.fide.length > 0) {
        children.push(el('h3', {}, t('Jugadores FIDE')), ...results.fide.map((p) => this.fideRow(p)));
      }
      if (results.lichess.length > 0) {
        children.push(
          el('h3', {}, t('Cuentas de Lichess')),
          ...results.lichess.map((u) =>
            el(
              'div',
              { className: 'game-item bc-game', onclick: () => this.open({ source: 'lichess', id: u.id }) },
              el('div', { className: 'bc-players' }, el('div', { className: 'bc-player' }, this.avatar(null), ...this.title(u.username, u.title)))
            )
          )
        );
        if (results.exact) children.push(el('div', { className: 'muted bc-hint' }, t('Sin iniciar sesión en Lichess solo se encuentra el nombre de usuario exacto.')));
      } else if (results.exact && results.fide.length === 0) {
        children.push(el('div', { className: 'muted bc-hint' }, t('Sin iniciar sesión en Lichess solo se encuentra el nombre de usuario exacto.')));
      }
      if (results.fide.length === 0 && results.lichess.length === 0) children.push(el('div', { className: 'muted' }, t('Sin resultados.')));
    } else {
      children.push(el('div', { className: 'muted' }, t('Busca por nombre en la lista FIDE o por usuario de Lichess.')));
    }
    host.replaceChildren(...children);
  }

  async search(host, query) {
    this.query = query;
    if (query.length < 2) return;
    this.status = t('Buscando…');
    this.results = null;
    this.renderSearch(host);
    const result = await this.ctx.lichess.playersSearch(query);
    this.status = result.ok ? '' : t('No se pudo cargar: {error}', { error: result.error });
    this.results = result.ok ? result.data : null;
    if (host.isConnected) this.renderSearch(host);
  }

  fideRow(p) {
    const ratings = [p.standard, p.rapid, p.blitz].filter((n) => n).join(' · ');
    return el(
      'div',
      { className: 'game-item bc-game', onclick: () => this.open({ source: 'fide', data: p }) },
      el(
        'div',
        { className: 'bc-players' },
        el('div', { className: 'bc-player' }, this.avatar(p.photo), ...this.title(p.name, p.title)),
        el('div', { className: 'muted bc-sub' }, [p.federation, ratings].filter(Boolean).join(' · '))
      )
    );
  }

  // ---------- profile ----------

  /** Draws a player profile into `host`; `back` returns to the list. */
  async renderProfile(host, entry, back) {
    const backBtn = el('button', { className: 'btn', onclick: back }, t('← Jugadores'));
    if (entry.source === 'fide') {
      host.replaceChildren(backBtn, this.fideCard(entry.data));
      return;
    }
    host.replaceChildren(backBtn, el('div', { className: 'muted' }, t('Cargando…')));
    const result = await this.ctx.lichess.playersUser(entry.id);
    if (!host.isConnected) return;
    if (!result.ok || !result.data) {
      host.replaceChildren(backBtn, el('div', { className: 'bc-error' }, result.ok ? t('Sin resultados.') : t('No se pudo cargar: {error}', { error: result.error })));
      return;
    }
    host.replaceChildren(backBtn, this.lichessCard(result.data));
  }

  portrait(photo, name, title, elo) {
    if (!photo?.medium && !photo?.small) return el('span', { className: 'bc-portrait anon' }, anonymousAvatar());
    const img = el('img', { className: 'bc-portrait zoomable', src: photo.small ?? photo.medium, alt: name, title: t('Ampliar foto') });
    img.addEventListener('click', () => this.showPhoto({ src: photo.medium ?? photo.small, name, title, elo, credit: photo.credit }));
    img.addEventListener('error', () => img.replaceWith(el('span', { className: 'bc-portrait anon' }, anonymousAvatar())));
    return img;
  }

  stat(label, value) {
    return value === null || value === undefined || value === ''
      ? null
      : el('div', { className: 'bc-stat' }, el('div', { className: 'bc-stat-value' }, String(value)), el('div', { className: 'muted' }, label));
  }

  fideCard(p) {
    const country = p.federation ? (regionNames()?.of(p.federation.slice(0, 2)) ?? p.federation) : null;
    return el(
      'div',
      { className: 'card bc-profile' },
      el(
        'div',
        { className: 'bc-profile-head' },
        this.portrait(p.photo, p.name, p.title, p.standard),
        el('div', {}, el('div', { className: 'bc-profile-name' }, ...this.title(p.name, p.title)), el('div', { className: 'muted' }, [p.federation, p.year ? t('Nacido en {year}', { year: p.year }) : null].filter(Boolean).join(' · ')))
      ),
      el('div', { className: 'bc-stats' }, this.stat(t('Estándar'), p.standard), this.stat(t('Rápidas'), p.rapid), this.stat(t('Blitz'), p.blitz)),
      el('div', { className: 'muted bc-hint' }, t('Elo FIDE.') + (country ? ` ${country}.` : ''))
    );
  }

  lichessCard(u) {
    const perfs = Object.entries(u.perfs);
    const games = u.count;
    return el(
      'div',
      { className: 'card bc-profile' },
      el(
        'div',
        { className: 'bc-profile-head' },
        this.portrait(null, u.username, u.title, null),
        el(
          'div',
          {},
          el('div', { className: 'bc-profile-name' }, ...this.title(u.username, u.title)),
          el('div', { className: 'muted' }, [u.realName, u.country ? (regionNames()?.of(u.country.toUpperCase()) ?? u.country) : null, u.createdAt ? t('Miembro desde {date}', { date: formatDate(u.createdAt) }) : null].filter(Boolean).join(' · '))
        )
      ),
      perfs.length > 0
        ? el('div', { className: 'bc-stats' }, ...perfs.map(([perf, v]) => this.stat(`${t(PERF_LABEL[perf])} · ${t('{n} partidas', { n: v.games })}`, `${v.rating}${v.prov ? '?' : ''}`)))
        : el('div', { className: 'muted' }, t('Sin partidas puntuadas')),
      games ? el('div', { className: 'muted bc-hint' }, t('{n} partidas: {w} ganadas, {d} tablas, {l} perdidas', { n: games.all, w: games.win, d: games.draw, l: games.loss })) : null,
      u.fideRating ? el('div', { className: 'muted bc-hint' }, t('Elo FIDE declarado: {n}', { n: u.fideRating })) : null,
      el('div', { className: 'muted bc-hint' }, t('Lichess no publica fotos de las cuentas.'))
    );
  }
}
