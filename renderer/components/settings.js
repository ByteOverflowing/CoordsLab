import { el } from '../core/util.js';
import { LANGUAGES, getLanguage, setLanguage, t } from '../core/i18n.js';

/** Settings modal: player name and Lichess account (OAuth). */
export function openSettings(ctx) {
  document.querySelector('.settings-overlay')?.remove();
  const { lichess } = ctx;

  const nameInput = el('input', { className: 'field', value: ctx.settings.name });
  const darkThemes = [
    ['londres', t('Londres'), ['#ce1322', '#1c1a1b', '#fff9f4', '#886b4a', '#f6ead8']],
    ['atardecer', t('Atardecer'), ['#f8b195', '#f67280', '#c0c684', '#6c5b7b', '#355c7d']],
    ['bosque', t('Bosque'), ['#99b898', '#fecea8', '#ff847c', '#e84a5f', '#2a363b']],
    ['oceano', t('Océano'), ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51']],
    ['clasico', t('Clásico'), ['#0b0e14', '#202839', '#f2b24a', '#6fd08c', '#ff6b5e']],
  ];
  const lightThemes = [
    ['amanecer', t('Amanecer'), ['#fbf4ee', '#f8b195', '#f67280', '#6c5b7b', '#355c7d']],
    ['menta', t('Menta'), ['#f4f8f1', '#99b898', '#fecea8', '#ff847c', '#4f7d52']],
    ['nube', t('Nube'), ['#f3f6fa', '#d7e0ec', '#7b8fab', '#355c7d', '#1f2a3a']],
  ];
  const boardThemes = [
    ['auto', t('Del tema'), null],
    ['green', t('Verde'), ['#ebecd0', '#739552']],
    ['slate', t('Pizarra'), ['#dde4ee', '#7b8fab']],
    ['wood', t('Madera'), ['#f0d9b5', '#b58863']],
  ];
  const chooser = (items, currentOf, apply, swatch) => {
    const row = el('div', { className: 'row', style: 'gap:8px' });
    const render = () => {
      row.innerHTML = '';
      for (const [key, label, colours] of items) {
        const active = currentOf() === key;
        row.append(
          el(
            'button',
            {
              className: 'btn',
              title: label,
              style: `display:flex;flex-direction:column;align-items:center;gap:7px;padding:9px 10px;${active ? 'border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)' : ''}`,
              onclick: () => {
                apply(key);
                ctx.store.save('settings', ctx.settings);
                render();
              },
            },
            swatch(colours),
            el('span', { style: 'font-size:12px' }, label)
          )
        );
      }
    };
    render();
    return row;
  };
  const stripSwatch = (colours) =>
    el('span', { style: 'display:flex;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px rgba(128,128,128,.35)' },
      ...colours.map((colour) => el('i', { style: `width:14px;height:26px;background:${colour}` })));
  const boardSwatch = (colours) =>
    colours
      ? el('span', { style: 'display:grid;grid-template-columns:repeat(2,17px);border-radius:5px;overflow:hidden' },
          el('i', { style: `height:17px;background:${colours[0]}` }),
          el('i', { style: `height:17px;background:${colours[1]}` }),
          el('i', { style: `height:17px;background:${colours[1]}` }),
          el('i', { style: `height:17px;background:${colours[0]}` }))
      : el('span', { style: 'display:grid;place-items:center;width:34px;height:34px;font-size:17px;color:var(--text-2)' }, '✦');
  const setTheme = (key) => {
    ctx.settings.theme = key;
    ctx.applyTheme(key);
  };
  const currentTheme = () => ctx.settings.theme ?? 'atardecer';
  const themeRow = el('div', { style: 'display:flex;flex-direction:column;gap:8px' });
  const rerenderThemes = () => {
    themeRow.replaceChildren(
      el('div', { className: 'muted', style: 'font-size:12px' }, t('Oscuros')),
      chooser(darkThemes, currentTheme, (key) => { setTheme(key); rerenderThemes(); }, stripSwatch),
      el('div', { className: 'muted', style: 'font-size:12px;margin-top:2px' }, t('Claros')),
      chooser(lightThemes, currentTheme, (key) => { setTheme(key); rerenderThemes(); }, stripSwatch)
    );
  };
  rerenderThemes();
  const boardRow = chooser(
    boardThemes,
    () => ctx.settings.boardTheme ?? 'auto',
    (key) => {
      ctx.settings.boardTheme = key;
      ctx.applyBoardTheme(key);
    },
    boardSwatch
  );
  const languageRow = el(
    'div',
    { className: 'row', style: 'gap:8px;flex-wrap:wrap' },
    ...LANGUAGES.map(([code, label]) =>
      el(
        'button',
        {
          className: 'btn',
          lang: code,
          style: code === getLanguage() ? 'border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)' : '',
          onclick: async () => {
            ctx.settings.lang = code;
            await ctx.store.save('settings', ctx.settings);
            setLanguage(code);
          },
        },
        label
      )
    )
  );
  const lichessBox = el('div', { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' });
  const message = el('div', { className: 'muted', style: 'font-size:12px' });

  const renderLichess = () => {
    lichessBox.innerHTML = '';
    lichessBox.append(el('h3', {}, t('Cuenta de Lichess')));
    if (lichess.loggedIn) {
      const acc = lichess.account;
      lichessBox.append(
        el('div', {}, el('b', {}, `${acc.title ? `${acc.title} ` : ''}${acc.username}`)),
        el('div', { className: 'muted' }, lichess.ratingsText() || t('Sin partidas puntuadas')),
        el('div', { className: 'muted', style: 'font-size:12px' }, t('Con la sesión iniciada puedes usar la base de datos de maestros y jugar contra personas reales en la pestaña «Jugar».')),
        el('button', { className: 'btn danger', onclick: async () => { await lichess.logout(); renderLichess(); } }, t('Cerrar sesión'))
      );
    } else {
      lichessBox.append(
        el('div', { className: 'muted', style: 'font-size:12px' }, t('Se abrirá tu navegador para autorizar la aplicación en lichess.org (OAuth2 con PKCE). La contraseña nunca pasa por esta aplicación.')),
        el('button', {
          className: 'btn primary',
          onclick: async (event) => {
            event.target.disabled = true;
            message.textContent = t('Esperando la autorización en el navegador…');
            const result = await lichess.login();
            message.textContent = result.ok ? '' : t('No se pudo iniciar sesión: {error}', { error: result.error });
            renderLichess();
          },
        }, t('Iniciar sesión con Lichess'))
      );
    }
    lichessBox.append(message);
  };
  renderLichess();

  const close = () => {
    const name = nameInput.value.trim() || 'Jugador';
    if (name !== ctx.settings.name) {
      ctx.settings.name = name;
      ctx.store.save('settings', ctx.settings);
    }
    overlay.remove();
  };
  const overlay = el(
    'div',
    { className: 'modal-overlay settings-overlay' },
    el(
      'div',
      { className: 'modal card', style: 'width:460px' },
      el('h3', {}, t('⚙ Configuración')),
      el('label', { style: 'display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:13px' }, t('Tu nombre'), nameInput),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('h3', {}, t('Idioma')), languageRow),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('h3', {}, t('Tema de color')), themeRow),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px' }, el('h3', {}, t('Tablero')), boardRow),
      el(
        'div',
        { style: 'display:flex;flex-direction:column;gap:8px' },
        el('h3', {}, t('Jugar')),
        el(
          'label',
          { className: 'switch-row' },
          el('input', {
            type: 'checkbox',
            checked: ctx.settings.premoves === true,
            onchange: (event) => {
              ctx.settings.premoves = event.target.checked;
              ctx.store.save('settings', ctx.settings);
            },
          }),
          el('span', { className: 'track' }),
          t('Premoves (mover antes de tu turno)')
        )
      ),
      lichessBox,
      el('div', { className: 'row', style: 'justify-content:flex-end' }, el('button', { className: 'btn', onclick: close }, t('Cerrar')))
    )
  );
  document.body.append(overlay);
}
