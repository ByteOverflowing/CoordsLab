import { el } from '../../core/util.js';
import { FORMATS } from './formats.js';
import { AXES, scoreAxes } from './metrics.js';
import { buildRadar } from './radar.js';

const WINDOW_SIZE = 20; // games per format shown on the chart
const MIN_PREVIOUS_GAMES = 5; // games before the window needed to draw the comparison outline
const TREND_THRESHOLD = 3; // points of change shown as an arrow
const IMPORT_INTERVAL_MS = 60 * 60 * 1000;

/**
 * "Perfil" tab: one radar chart per time format (bullet, blitz, rapid, classical) built from the
 * player's latest rated Lichess games. The games are downloaded from their account and analysed
 * with Stockfish while this tab is open.
 */
export class ProfileMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.service = ctx.profile;
    this.format = 'blitz';
    this.active = false;
    this.token = 0;
    this.run = null;
    this.importing = false;
    this.importMessage = '';
    this.build();
  }

  build() {
    this.formatButtons = new Map();
    const seg = el('div', { className: 'seg' });
    for (const format of FORMATS) {
      const button = el('button', { title: format.rule, onclick: () => this.setFormat(format.id) });
      this.formatButtons.set(format.id, button);
      seg.append(button);
    }
    this.summary = el('div', { className: 'muted' });
    this.chart = el('div', { className: 'card radar-card' });
    this.legend = el('div', { className: 'muted', style: 'font-size:12px;text-align:center' });
    this.axisList = el('div', { className: 'card axis-list' });

    this.statusText = el('div', { className: 'muted' });
    this.progressBar = el('div');
    this.progress = el('div', { className: 'progress', style: 'display:none' }, this.progressBar);
    this.importBtn = el('button', { className: 'btn', onclick: () => this.importGames(true) }, '↻ Actualizar desde Lichess');
    this.analyseBtn = el('button', { className: 'btn primary', onclick: () => this.startAnalysis() }, 'Analizar partidas pendientes');
    this.statusCard = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      this.statusText,
      this.progress,
      el('div', { className: 'row grow' }, this.importBtn, this.analyseBtn)
    );
    this.root.append(
      seg,
      this.summary,
      this.chart,
      this.legend,
      this.axisList,
      this.statusCard,
      el(
        'div',
        { className: 'muted', style: 'font-size:12px' },
        'Formatos según Lichess (duración estimada = tiempo inicial + 40 × incremento): bullet, menos de 3 min; blitz, de 3 a 8; rápidas, de 8 a 25; clásicas, 25 o más. Se usan tus últimas 20 partidas puntuadas de cada formato. 100 en un área significa un nivel muy fuerte.'
      )
    );
  }

  setFormat(format) {
    this.format = format;
    this.render();
    this.startAnalysis();
  }

  // ---------- drawing ----------

  render() {
    for (const format of FORMATS) {
      const button = this.formatButtons.get(format.id);
      button.textContent = `${format.label} (${Math.min(WINDOW_SIZE, this.service.analysed(format.id).length)})`;
      button.classList.toggle('active', format.id === this.format);
    }
    const analysed = this.service.analysed(this.format);
    const recent = analysed.slice(0, WINDOW_SIZE);
    const earlier = analysed.slice(WINDOW_SIZE, WINDOW_SIZE * 2);
    const scores = scoreAxes(recent);
    const previous = earlier.length >= MIN_PREVIOUS_GAMES ? scoreAxes(earlier) : null;
    const label = FORMATS.find((format) => format.id === this.format).label.toLowerCase();

    this.summary.textContent = this.summaryText(recent.length, label);
    this.chart.replaceChildren(
      buildRadar({
        axes: AXES.map((axis) => ({ label: axis.label, value: scores[axis.id].value })),
        previous: previous ? AXES.map((axis) => previous[axis.id].value) : null,
      })
    );
    this.legend.textContent = previous ? `Línea discontinua: tus ${earlier.length} partidas anteriores.` : '';
    this.renderAxes(scores, previous);
    this.renderStatus();
  }

  summaryText(count, label) {
    if (!this.ctx.lichess.loggedIn) return 'Inicia sesión en Lichess (⚙) para ver tu perfil con tus partidas puntuadas.';
    if (count === 0) return `Aún no hay partidas ${label} analizadas.`;
    return `${count} partidas ${label} analizadas.`;
  }

  renderAxes(scores, previous) {
    const measured = AXES.filter((axis) => scores[axis.id].value !== null);
    const weakest = measured.length >= 2 ? measured.reduce((low, axis) => (scores[axis.id].value < scores[low.id].value ? axis : low)) : null;
    this.axisList.replaceChildren(
      ...AXES.map((axis) => {
        const { value, samples } = scores[axis.id];
        const before = previous?.[axis.id].value ?? null;
        const delta = value !== null && before !== null ? value - before : 0;
        const trend = Math.abs(delta) < TREND_THRESHOLD ? '' : delta > 0 ? ` ▲ ${Math.round(delta)}` : ` ▼ ${Math.round(-delta)}`;
        const isWeakest = weakest?.id === axis.id;
        return el(
          'div',
          { className: `axis-row${isWeakest ? ' weakest' : ''}` },
          el(
            'div',
            { className: 'axis-head' },
            el('strong', {}, axis.label),
            el('span', { className: `axis-score${delta < 0 ? ' down' : delta > 0 ? ' up' : ''}` }, value === null ? 'sin datos' : `${Math.round(value)}${trend}`)
          ),
          el('div', { className: 'muted' }, axis.description),
          isWeakest
            ? el(
                'div',
                { className: 'axis-advice' },
                `Tu punto más débil. ${axis.advice} `,
                el('button', { className: 'btn small', onclick: () => this.ctx.switchTab(axis.tab) }, 'Entrenar')
              )
            : null,
          value === null ? el('div', { className: 'muted', style: 'font-size:12px' }, `Faltan datos (${samples} registrados).`) : null
        );
      })
    );
  }

  renderStatus() {
    const pending = this.service.pending().length;
    const loggedIn = this.ctx.lichess.loggedIn;
    this.importBtn.style.display = loggedIn ? '' : 'none';
    this.importBtn.disabled = this.importing;
    this.analyseBtn.style.display = pending > 0 && !this.run ? '' : 'none';
    this.progress.style.display = this.run ? '' : 'none';
    const parts = [this.importMessage];
    if (!this.run && pending > 0) parts.push(`${pending} partidas por analizar.`);
    this.statusText.textContent = parts.filter(Boolean).join(' ');
    this.statusCard.style.display = loggedIn || pending > 0 ? 'flex' : 'none';
  }

  // ---------- importing and analysing ----------

  /** Downloads the latest rated games of every format (at most once an hour unless forced). */
  async importGames(force = false) {
    const account = this.ctx.lichess.account;
    if (!account || this.importing) return;
    if (!force && Date.now() - this.service.lastImportAt < IMPORT_INTERVAL_MS) return;
    this.importing = true;
    this.renderStatus();
    const { added, error } = await this.service.importRecent(account.username, {
      onStatus: (text) => {
        this.importMessage = text;
        if (this.active) this.renderStatus();
      },
    });
    this.importing = false;
    this.importMessage = error ? `No se pudieron descargar las partidas: ${error}.` : added > 0 ? `${added} partidas nuevas descargadas.` : 'Tus partidas están al día.';
    if (this.active) this.render();
  }

  async startAnalysis() {
    await this.run?.catch(() => {}); // A run stopped by leaving the tab may still be finishing.
    if (this.run || !this.active || this.service.pending().length === 0) return;
    const token = (this.token += 1);
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    this.run = this.service
      .analysePending({
        prefer: this.format,
        isCancelled: () => token !== this.token || !this.active,
        onProgress: (done, total) => {
          this.importMessage = done < total ? `Analizando partida ${done + 1} de ${total}…` : 'Análisis completado.';
          this.progressBar.style.width = `${(done / Math.max(1, total)) * 100}%`;
          if (this.active) this.renderStatus();
        },
        onGameDone: () => this.active && this.render(),
      })
      .finally(() => {
        this.run = null;
        if (this.active) this.render();
      });
    this.renderStatus();
  }

  // ---------- mode interface ----------

  async activate() {
    this.active = true;
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    this.ctx.setEvalBar(null);
    this.ctx.board.setInteractive(false);
    this.ctx.chess.reset();
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    this.ctx.setPlayers({ name: 'Rival', icon: '♟' }, { name: 'Tú', icon: '🎓' });
    await this.service.load();
    this.render();
    await this.importGames();
    this.startAnalysis();
  }

  deactivate() {
    this.active = false;
    this.token += 1;
    if (this.run) this.ctx.engine.stop();
    this.ctx.liveAnalysis = true;
  }
}
