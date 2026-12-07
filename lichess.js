// Loaded with require() by the desktop app and with a plain <script> by the web app (which replaces login()).
(function (root) {
// Only the desktop login needs these Node modules.
const crypto = typeof require === 'function' ? require('crypto') : null;
const http = typeof require === 'function' ? require('http') : null;

const CLIENT_ID = 'coordslab';
const SCOPES = 'board:play preference:read';
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const base64url = (buffer) =>
  buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Lichess integration (OAuth2 PKCE + Board API + opening explorer).
 * Runs in the main process. All side effects are injected so it can be tested.
 */
class Lichess {
  constructor({ fetchImpl, openExternal, loadToken, saveToken, emit, baseUrl, explorerUrl }) {
    this.fetch = fetchImpl;
    this.openExternal = openExternal;
    this.loadToken = loadToken;
    this.saveToken = saveToken;
    this.emit = emit;
    this.baseUrl = baseUrl ?? 'https://lichess.org';
    this.explorerUrl = explorerUrl ?? 'https://explorer.lichess.ovh';
    this.token = loadToken() ?? null;
    this.account = null;
    this.eventsAbort = null;
    this.seekAbort = null;
    this.gameAborts = new Map();
  }

  headers(extra = {}) {
    return this.token ? { Authorization: `Bearer ${this.token}`, ...extra } : extra;
  }

  // ---------- OAuth (authorization code + PKCE) ----------

  async login() {
    const verifier = base64url(crypto.randomBytes(32));
    const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
    const state = base64url(crypto.randomBytes(16));

    const { code, redirectUri } = await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          `<html><body style="font-family:sans-serif;background:#262421;color:#eee;text-align:center;padding-top:80px">` +
            (ok
              ? '<h2>✔ Sesión iniciada</h2><p>Ya puedes volver a la aplicación.</p>'
              : '<h2>✗ No se pudo iniciar sesión</h2><p>Vuelve a intentarlo desde la aplicación.</p>') +
            '</body></html>'
        );
        clearTimeout(timer);
        server.close();
        if (ok) resolve({ code: url.searchParams.get('code'), redirectUri: this.redirectUri });
        else reject(new Error(url.searchParams.get('error') ?? 'Autorización cancelada'));
      });
      const timer = setTimeout(() => {
        server.close();
        reject(new Error('Tiempo de espera agotado'));
      }, LOGIN_TIMEOUT_MS);
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        this.redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
        const params = new URLSearchParams({
          response_type: 'code',
          client_id: CLIENT_ID,
          redirect_uri: this.redirectUri,
          scope: SCOPES,
          code_challenge_method: 'S256',
          code_challenge: challenge,
          state,
        });
        this.openExternal(`${this.baseUrl}/oauth?${params}`);
      });
    });

    return this.exchangeCode({ code, verifier, redirectUri });
  }

  /** Last step of the login: trades the authorization code for a token and starts the event stream. */
  async exchangeCode({ code, verifier, redirectUri }) {
    const response = await this.fetch(`${this.baseUrl}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
        client_id: CLIENT_ID,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) {
      throw new Error(data.error_description ?? data.error ?? `Error ${response.status}`);
    }
    this.token = data.access_token;
    this.saveToken(this.token);
    const account = await this.getAccount();
    this.startEvents();
    return account;
  }

  async logout() {
    this.stopEvents();
    this.cancelSeek();
    if (this.token) {
      try {
        await this.fetch(`${this.baseUrl}/api/token`, { method: 'DELETE', headers: this.headers() });
      } catch {
        // The token is dropped locally anyway.
      }
    }
    this.token = null;
    this.account = null;
    this.saveToken(null);
  }

  async getAccount() {
    if (!this.token) return null;
    const response = await this.fetch(`${this.baseUrl}/api/account`, { headers: this.headers() });
    if (response.status === 401) {
      this.token = null;
      this.saveToken(null);
      return null;
    }
    if (!response.ok) throw new Error(`Error ${response.status}`);
    const data = await response.json();
    const perfs = {};
    for (const [key, value] of Object.entries(data.perfs ?? {})) {
      if (value && typeof value.rating === 'number') perfs[key] = { rating: value.rating, games: value.games };
    }
    this.account = { id: data.id, username: data.username, title: data.title ?? null, perfs };
    return this.account;
  }

  // ---------- opening explorer ----------

  async explorer(db, fen) {
    if (!this.token) return { ok: false, error: 'login' };
    const path = db === 'lichess' ? 'lichess' : 'masters';
    const params = new URLSearchParams({ fen, moves: '12', topGames: '0', recentGames: '0' });
    if (path === 'lichess') {
      params.set('ratings', '2000,2200,2500');
      params.set('speeds', 'rapid,classical');
    }
    const response = await this.fetch(`${this.explorerUrl}/${path}?${params}`, { headers: this.headers() });
    if (!response.ok) return { ok: false, error: `Error ${response.status}` };
    const data = await response.json();
    return {
      ok: true,
      white: data.white,
      draws: data.draws,
      black: data.black,
      moves: (data.moves ?? []).map((m) => ({
        uci: m.uci,
        san: m.san,
        white: m.white,
        draws: m.draws,
        black: m.black,
        averageRating: m.averageRating ?? null,
      })),
    };
  }

  // ---------- broadcasts (public endpoints, no session needed) ----------

  async getPublic(path) {
    const response = await this.fetch(`${this.baseUrl}${path}`, { headers: { Accept: 'application/json' } });
    if (response.status === 429) throw new Error('Lichess limitó las peticiones; espera un minuto');
    if (!response.ok) throw new Error(`Error ${response.status}`);
    return response;
  }

  /** Normalised broadcast card used by the list views. */
  static broadcastCard(entry) {
    const { tour, round, group } = entry;
    return {
      tourId: tour.id,
      name: group ?? tour.name,
      tourName: tour.name,
      tier: tour.tier ?? 0,
      location: tour.info?.location ?? '',
      players: tour.info?.players ?? '',
      format: tour.info?.format ?? '',
      image: tour.image ?? null,
      dates: tour.dates ?? [],
      round: round
        ? { id: round.id, name: round.name, ongoing: !!round.ongoing, startsAt: round.startsAt ?? null }
        : null,
    };
  }

  /** Live and past broadcasts (past ones paginated). */
  async broadcastTop(page = 1) {
    const response = await this.getPublic(`/api/broadcast/top?page=${Number(page) || 1}`);
    const data = await response.json();
    return {
      active: (data.active ?? []).map(Lichess.broadcastCard),
      past: (data.past?.currentPageResults ?? []).map(Lichess.broadcastCard),
      nextPage: data.past?.nextPage ?? null,
    };
  }

  async broadcastSearch(query) {
    const response = await this.getPublic(`/api/broadcast/search?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    return (data.currentPageResults ?? []).map(Lichess.broadcastCard);
  }

  /** Rounds of one broadcast tournament. */
  async broadcastTour(tourId) {
    const response = await this.getPublic(`/api/broadcast/${encodeURIComponent(tourId)}`);
    const data = await response.json();
    return {
      name: data.group ?? data.tour.name,
      defaultRoundId: data.defaultRoundId ?? null,
      rounds: (data.rounds ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        ongoing: !!r.ongoing,
        finished: !!r.finished,
        startsAt: r.startsAt ?? null,
      })),
    };
  }

  /**
   * Data only the round's JSON carries: the seconds the side to move has already been thinking per
   * game (the PGN clocks are frozen at the last move, so the running clock needs it to tick) and the
   * player photos, keyed by FIDE id.
   */
  async broadcastRoundInfo(roundId) {
    const response = await this.getPublic(`/api/broadcast/-/-/${encodeURIComponent(roundId)}`);
    const data = await response.json();
    return {
      think: Object.fromEntries((data.games ?? []).map((g) => [g.id, g.thinkTime ?? 0])),
      photos: data.photos ?? {},
    };
  }

  /** PGN of every game in a round (moves with clock comments); refreshed by polling. */
  async broadcastRoundPgn(roundId) {
    const response = await this.fetch(`${this.baseUrl}/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`);
    if (response.status === 429) throw new Error('Lichess limitó las peticiones; espera un minuto');
    if (!response.ok) throw new Error(`Error ${response.status}`);
    return response.text();
  }

  // ---------- players ----------

  static PERFS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical'];

  /** Leaderboard of one speed (public). */
  async topPlayers(perf, nb = 20) {
    if (!Lichess.PERFS.includes(perf)) throw new Error('Modalidad no válida');
    const response = await this.getPublic(`/api/player/top/${Math.min(Math.max(Number(nb) || 20, 1), 50)}/${perf}`);
    const data = await response.json();
    return (data.users ?? []).map((user) => ({
      id: user.id,
      username: user.username,
      title: user.title ?? null,
      rating: user.perfs?.[perf]?.rating ?? null,
      progress: user.perfs?.[perf]?.progress ?? 0,
    }));
  }

  /** One Lichess account: ratings per speed, games and account age. */
  async lichessUser(id) {
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(id)) throw new Error('Nombre de usuario no válido');
    const response = await this.fetch(`${this.baseUrl}/api/user/${encodeURIComponent(id)}`, {
      headers: this.headers({ Accept: 'application/json' }),
    });
    if (response.status === 404) return null;
    if (response.status === 429) throw new Error('Lichess limitó las peticiones; espera un minuto');
    if (!response.ok) throw new Error(`Error ${response.status}`);
    const data = await response.json();
    const perfs = {};
    for (const perf of Lichess.PERFS) {
      const value = data.perfs?.[perf];
      if (value && value.games > 0) perfs[perf] = { rating: value.rating, games: value.games, prov: !!value.prov };
    }
    return {
      id: data.id,
      username: data.username,
      title: data.title ?? null,
      createdAt: data.createdAt ?? null,
      seenAt: data.seenAt ?? null,
      country: data.profile?.country ?? null,
      realName: [data.profile?.firstName, data.profile?.lastName].filter(Boolean).join(' ') || null,
      fideRating: data.profile?.fideRating ?? null,
      bio: data.profile?.bio ?? null,
      perfs,
      count: data.count ? { all: data.count.all, win: data.count.win, draw: data.count.draw, loss: data.count.loss } : null,
      url: data.url ?? `${this.baseUrl}/@/${data.username}`,
    };
  }

  /**
   * Finds Lichess accounts by name. Prefix search (autocomplete) needs a signed-in session; without
   * one only an exact username can be looked up.
   */
  async searchLichessUsers(term) {
    if (this.token) {
      const params = new URLSearchParams({ term, object: 'true', nb: '8' });
      const response = await this.fetch(`${this.baseUrl}/api/player/autocomplete?${params}`, {
        headers: this.headers({ Accept: 'application/json' }),
      });
      if (response.ok) {
        const data = await response.json();
        const list = Array.isArray(data) ? data : (data.result ?? []);
        return { exact: false, users: list.map((u) => ({ id: u.id ?? String(u.name).toLowerCase(), username: u.name ?? u.username, title: u.title ?? null })) };
      }
    }
    const user = /^[A-Za-z0-9_-]{2,30}$/.test(term) ? await this.lichessUser(term).catch(() => null) : null;
    return { exact: true, users: user ? [{ id: user.id, username: user.username, title: user.title }] : [] };
  }

  /** FIDE players by name (public): rating per speed and the organisers' photo when there is one. */
  async searchFide(query) {
    const response = await this.getPublic(`/api/fide/player?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    return (Array.isArray(data) ? data : []).slice(0, 12).map((p) => ({
      id: p.id,
      name: p.name,
      federation: p.federation ?? null,
      year: p.year ?? null,
      title: p.title ?? null,
      standard: p.standard ?? null,
      rapid: p.rapid ?? null,
      blitz: p.blitz ?? null,
      photo: p.photo ? { small: p.photo.small, medium: p.photo.medium, credit: p.photo.credit ?? '' } : null,
    }));
  }

  // ---------- game history ----------

  /**
   * The user's latest finished rated games of one speed (bullet, blitz, rapid, classical), newest
   * first. Moves come as SAN. `token` can override the stored session (used for development).
   */
  async userGames({ username, perf, max = 20, token = this.token }) {
    if (!token) return { ok: false, error: 'login' };
    const params = new URLSearchParams({
      max: String(max),
      rated: 'true',
      perfType: perf,
      moves: 'true',
      tags: 'false',
      clocks: 'false',
      evals: 'false',
      opening: 'false',
      ongoing: 'false',
    });
    const response = await this.fetch(`${this.baseUrl}/api/games/user/${encodeURIComponent(username)}?${params}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/x-ndjson' },
    });
    if (response.status === 429) return { ok: false, error: 'Lichess limitó las peticiones; espera un minuto' };
    if (!response.ok) return { ok: false, error: `Error ${response.status}` };
    const text = await response.text();
    const side = (player) => ({
      id: player?.user?.id ?? null,
      name: player?.user?.name ?? (player?.aiLevel ? `Stockfish nivel ${player.aiLevel}` : 'Anónimo'),
      rating: player?.rating ?? null,
    });
    const games = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .map((game) => ({
        id: game.id,
        rated: !!game.rated,
        variant: game.variant,
        speed: game.speed,
        status: game.status,
        winner: game.winner ?? null,
        createdAt: game.createdAt,
        moves: game.moves ?? '',
        initialFen: game.initialFen ?? null,
        white: side(game.players?.white),
        black: side(game.players?.black),
      }));
    return { ok: true, games };
  }

  // ---------- streaming helpers ----------

  /** Reads an NDJSON response, calling onLine for each parsed object. Resolves when the stream ends. */
  async streamNdjson(url, options, onLine) {
    const response = await this.fetch(url, options);
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Error ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          onLine(JSON.parse(trimmed));
        } catch {
          // Ignore lines that are not JSON.
        }
      }
    }
  }

  startEvents() {
    if (!this.token || this.eventsAbort) return;
    const controller = new AbortController();
    this.eventsAbort = controller;
    const loop = async () => {
      while (!controller.signal.aborted && this.token) {
        try {
          await this.streamNdjson(
            `${this.baseUrl}/api/stream/event`,
            { headers: this.headers(), signal: controller.signal },
            (event) => this.emit('lichess:event', event)
          );
        } catch (error) {
          if (controller.signal.aborted) return;
          this.emit('lichess:error', String(error.message ?? error));
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    };
    loop();
  }

  stopEvents() {
    this.eventsAbort?.abort();
    this.eventsAbort = null;
    for (const controller of this.gameAborts.values()) controller.abort();
    this.gameAborts.clear();
  }

  // ---------- Board API ----------

  /** Creates a seek. The HTTP request stays open until a game starts or it is cancelled. */
  async seek({ time, increment, rated, color, ratingRange }) {
    this.cancelSeek();
    const controller = new AbortController();
    this.seekAbort = controller;
    const body = new URLSearchParams({
      time: String(time),
      increment: String(increment),
      rated: rated ? 'true' : 'false',
      color: color ?? 'random',
    });
    if (ratingRange) body.set('ratingRange', ratingRange);
    try {
      await this.streamNdjson(
        `${this.baseUrl}/api/board/seek`,
        {
          method: 'POST',
          headers: this.headers({ 'Content-Type': 'application/x-www-form-urlencoded' }),
          body: body.toString(),
          signal: controller.signal,
        },
        () => {}
      );
    } catch (error) {
      if (!controller.signal.aborted) this.emit('lichess:error', String(error.message ?? error));
    }
    if (this.seekAbort === controller) this.seekAbort = null;
    this.emit('lichess:seek-end', {});
  }

  cancelSeek() {
    this.seekAbort?.abort();
    this.seekAbort = null;
  }

  async openGame(gameId) {
    this.gameAborts.get(gameId)?.abort();
    const controller = new AbortController();
    this.gameAborts.set(gameId, controller);
    try {
      await this.streamNdjson(
        `${this.baseUrl}/api/board/game/stream/${encodeURIComponent(gameId)}`,
        { headers: this.headers(), signal: controller.signal },
        (data) => this.emit('lichess:game', { id: gameId, data })
      );
    } catch (error) {
      if (!controller.signal.aborted) this.emit('lichess:error', String(error.message ?? error));
    }
    this.emit('lichess:game', { id: gameId, data: { type: 'streamEnd' } });
  }

  async post(path) {
    const response = await this.fetch(`${this.baseUrl}${path}`, { method: 'POST', headers: this.headers() });
    if (response.ok) return { ok: true };
    const text = await response.text().catch(() => '');
    let message = text;
    try {
      message = JSON.parse(text).error ?? text;
    } catch {
      // Plain-text error.
    }
    return { ok: false, error: message || `Error ${response.status}` };
  }

  move(gameId, uci) {
    return this.post(`/api/board/game/${encodeURIComponent(gameId)}/move/${encodeURIComponent(uci)}`);
  }

  resign(gameId) {
    return this.post(`/api/board/game/${encodeURIComponent(gameId)}/resign`);
  }

  abort(gameId) {
    return this.post(`/api/board/game/${encodeURIComponent(gameId)}/abort`);
  }

  draw(gameId, answer) {
    return this.post(`/api/board/game/${encodeURIComponent(gameId)}/draw/${answer === 'no' ? 'no' : 'yes'}`);
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Lichess };
else root.CoordsLichess = { Lichess };
})(typeof globalThis !== 'undefined' ? globalThis : this);
