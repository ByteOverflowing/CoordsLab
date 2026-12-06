/** Renderer-side wrapper over the Lichess bridge exposed by the preload script. */
export class LichessClient {
  constructor() {
    this.account = null;
    this.listeners = new Map();
    for (const channel of ['event', 'game', 'seek-end', 'error']) {
      window.api.onLichessEvent(channel, (payload) => this.emit(channel, payload));
    }
  }

  on(name, handler) {
    const list = this.listeners.get(name) ?? [];
    list.push(handler);
    this.listeners.set(name, list);
  }

  emit(name, payload) {
    for (const handler of this.listeners.get(name) ?? []) handler(payload);
  }

  get loggedIn() {
    return this.account !== null;
  }

  async refresh() {
    const result = await window.api.lichessStatus();
    this.account = result.ok ? result.data : null;
    this.emit('account', this.account);
    return this.account;
  }

  async login() {
    const result = await window.api.lichessLogin();
    if (result.ok) {
      this.account = result.data;
      this.emit('account', this.account);
    }
    return result;
  }

  async logout() {
    await window.api.lichessLogout();
    this.account = null;
    this.emit('account', null);
  }

  async explorer(db, fen) {
    const result = await window.api.lichessExplorer(db, fen);
    if (!result.ok) return { ok: false, error: result.error };
    return result.data;
  }

  /** Latest rated games of `perf` for `username`; resolves `{ ok, games | error }`. */
  async userGames(username, perf, max = 20) {
    const result = await window.api.lichessUserGames({ username, perf, max });
    return result.ok ? { ok: true, games: result.data } : { ok: false, error: result.error };
  }

  /** Player calls resolve `{ ok, data | error }`; leaderboards and FIDE search need no session. */
  playersTop(perf) {
    return window.api.playersTop(perf);
  }

  playersUser(id) {
    return window.api.playersUser(id);
  }

  playersSearch(query) {
    return window.api.playersSearch(query);
  }

  /** Broadcast calls resolve `{ ok, data | error }`; they work without a Lichess session. */
  broadcastTop(page = 1) {
    return window.api.broadcastTop(page);
  }

  broadcastSearch(query) {
    return window.api.broadcastSearch(query);
  }

  broadcastTour(tourId) {
    return window.api.broadcastTour(tourId);
  }

  broadcastRound(roundId) {
    return window.api.broadcastRound(roundId);
  }

  broadcastPgn(roundId) {
    return window.api.broadcastPgn(roundId);
  }

  seek(params) {
    window.api.lichessSeek(params);
  }

  cancelSeek() {
    window.api.lichessCancelSeek();
  }

  openGame(id) {
    window.api.lichessOpenGame(id);
  }

  move(id, uci) {
    return window.api.lichessMove(id, uci);
  }

  resign(id) {
    return window.api.lichessResign(id);
  }

  abort(id) {
    return window.api.lichessAbort(id);
  }

  draw(id, answer) {
    return window.api.lichessDraw(id, answer);
  }

  /** "Blitz 2100 · Rápidas 2200 …" style summary for the account chip. */
  ratingsText() {
    if (!this.account) return '';
    const names = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rápida', classical: 'Clásica' };
    return Object.entries(names)
      .filter(([key]) => this.account.perfs[key])
      .map(([key, label]) => `${label} ${this.account.perfs[key].rating}`)
      .join(' · ');
  }
}
