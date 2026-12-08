// Page translations. Spanish is the source text in index.html; the other languages replace it in place.
// The language is auto-detected from the browser, can be changed with the selector in the nav bar and
// is remembered in localStorage. Same languages as the app: es, en, pt, fr.
(() => {
  const LANGS = { es: 'Español', en: 'English', pt: 'Português', fr: 'Français' };
  const DICT = {
    "es": {
      "hero_title": "Tu laboratorio de ajedrez, gratis",
      "hero_lead": "Revisa partidas, construye repertorios y entrena finales con Stockfish en tu equipo.",
      "dl_linux": "Descargar para Linux",
      "dl_windows": "Descargar para Windows",
      "dl_android": "Descargar para Android",
      "an_title": "Cada jugada con su veredicto",
      "an_lead": "Revisa cualquier PGN con Stockfish: jugadas brillantes, errores y una gráfica de la ventaja.",
      "an_p": "Guarda las revisiones y comenta cada jugada con clic derecho.",
      "live_title": "Los broadcasts de Lichess, en tu tablero",
      "live_lead": "Sigue el campeonato del mundo y los grandes torneos jugada a jugada, con los relojes corriendo.",
      "live_f1": "Cada jugada se clasifica sola: brillante, imprecisión, error…",
      "live_f2": "Retrocede o prueba variantes sobre el tablero con Stockfish y vuelve a la partida con un clic.",
      "live_f3": "Flechas del motor con interruptor, y una tarjeta con el resultado cuando acaba la partida.",
      "rep_title": "Tu repertorio, generado desde la posición que elijas",
      "rep_lead": "Juega d4 e5 c4 en el tablero y pulsa Generar. Lichess propone, Stockfish descarta las dudosas.",
      "rep_f1": "23 aperturas en el catálogo, o empieza desde cero.",
      "rep_f2": "Rivales de tu nivel: usa tu Elo de Lichess o el de otra persona.",
      "rep_f3": "Cada jugada trae su porcentaje, sus partidas y su evaluación.",
      "train_title": "40 finales con teoría",
      "train_lead": "Cada final explica la idea, el plan y los errores típicos, y se practica contra Stockfish.",
      "m1_t": "Puzzles clásicos",
      "m1_p": "Sin reloj, con pista, solución y racha.",
      "m2_t": "Carrera",
      "m2_p": "Resuelve los que puedas antes del tiempo. Cada fallo cuesta 10 segundos.",
      "m3_t": "Tres vidas",
      "m3_p": "Pierdes si se acaba el tiempo o gastas las tres vidas antes.",
      "prof_title": "Un pentágono por formato",
      "prof_lead": "Descarga tus últimas 20 partidas puntuadas de bullet, blitz, rápidas y clásicas, y Stockfish mide cada área.",
      "ax1": "Apertura",
      "ax2": "Táctica",
      "ax3": "Finales",
      "ax4": "Conversión",
      "ax5": "Defensa",
      "prof_p": "Tu punto más débil te lleva directo a la pestaña que lo entrena.",
      "play_title": "Juega como quieras",
      "p1_t": "Contra Stockfish",
      "p1_s": "Del nivel 800 al máximo.",
      "p2_t": "En red local",
      "p2_s": "Con un amigo en tu casa.",
      "p3_t": "En Lichess",
      "p3_s": "Partidas reales con relojes y Elo.",
      "p4_t": "A ciegas",
      "p4_s": "Las piezas desaparecen. Escribe tus jugadas.",
      "p5_t": "Con tu entrenador",
      "p5_s": "Mira tu partida en directo, con flechas.",
      "p6_t": "En tu idioma",
      "p6_s": "Español, English, Português y Français.",
      "dls_title": "Descárgalo gratis",
      "dls_lead": "Sin cuenta ni anuncios. Solo necesitas Lichess si quieres jugar allí.",
      "file_linux": "Archivo AppImage (64 bits)",
      "file_win": "Archivo ZIP (64 bits)",
      "step_l1": "Dale permiso de ejecución al archivo.",
      "step_l2": "Haz doble clic o ejecútalo desde la terminal.",
      "step_w1": "Descomprime el archivo ZIP.",
      "step_w2": "Abre CoordsLab.exe.",
      "file_android": "Archivo APK",
      "step_a1": "Descarga el APK desde tu móvil y ábrelo.",
      "step_a2": "Si Android lo pide, permite instalarla.",
      "note": "Versión de 64 bits. En Windows puede aparecer el aviso de SmartScreen porque el programa aún no está firmado.",
      "footer": "Funciona con Stockfish, chess.js y la API pública de Lichess.",
      "alt_hero": "Pantalla de análisis del programa: tablero, barra de evaluación y la revisión de una partida con jugadas brillantes marcadas.",
      "alt_an": "Revisión de una partida: la gráfica de ventaja, la precisión de cada bando y el recuento de jugadas brillantes, errores y errores graves.",
      "alt_live": "Pestaña En vivo con una ronda del London Chess Classic: tablero con relojes, barra de evaluación, jugadas clasificadas y el botón de volver a la partida en vivo.",
      "alt_rep": "Constructor de repertorios con el árbol del Gambito de dama y la base de datos de maestros.",
      "alt_gen": "Asistente para generar repertorios: apertura, fuente de datos, nivel de los rivales, estilo y tamaño.",
      "alt_end": "Práctica de la posición de Lucena con la lista de finales y su teoría a la derecha.",
      "alt_puz": "Modo de tres vidas de los puzzles de Lichess con el reloj, las vidas y el contador de resueltos.",
      "alt_prof": "Perfil del jugador: gráfico de pentágono con apertura, táctica, finales, conversión y defensa.",
      "nav_home": "CoordsLab, inicio",
      "nav_dl": "Descargas",
      "title": "CoordsLab: descarga gratis para Windows y Linux",
      "desc": "Programa gratuito para analizar partidas con Stockfish, seguir en vivo los broadcasts de Lichess, generar repertorios, entrenar finales y puzzles, y jugar en Lichess. En español, inglés, portugués y francés. Para Windows y Linux.",
      "lang_label": "Idioma"
    },
    "en": {
      "title": "CoordsLab: free download for Windows and Linux",
      "desc": "Free program to analyze games with Stockfish, follow Lichess broadcasts live, generate repertoires, train endgames and puzzles, and play on Lichess. In Spanish, English, Portuguese and French. For Windows and Linux.",
      "lang_label": "Language",
      "nav_home": "CoordsLab, home",
      "nav_dl": "Downloads",
      "hero_title": "Your chess lab, free",
      "hero_lead": "Review games, build repertoires and train endgames with Stockfish on your own computer.",
      "dl_linux": "Download for Linux",
      "dl_windows": "Download for Windows",
      "dl_android": "Download for Android",
      "alt_hero": "The program's analysis screen: board, evaluation bar and the review of a game with brilliant moves marked.",
      "alt_an": "Game review: the advantage graph, each side's accuracy and the count of brilliant moves, mistakes and blunders.",
      "alt_live": "Live tab with a London Chess Classic round: board with clocks, evaluation bar, classified moves and the button to return to the live game.",
      "alt_rep": "Repertoire builder with the Queen's Gambit tree and the masters database.",
      "alt_gen": "Repertoire generator: opening, data source, opponent level, style and size.",
      "alt_end": "Practice of the Lucena position with the endgame list and its theory on the right.",
      "alt_puz": "Three-lives mode of the Lichess puzzles with the clock, the lives and the solved counter.",
      "alt_prof": "Player profile: pentagon chart with opening, tactics, endgames, conversion and defense.",
      "an_title": "Every move with its verdict",
      "an_lead": "Review any PGN with Stockfish: brilliant moves, mistakes and an advantage graph.",
      "an_p": "Save your reviews and comment on each move with a right click.",
      "live_title": "Lichess broadcasts, on your board",
      "live_lead": "Follow the World Championship and the big tournaments move by move, with the clocks running.",
      "live_f1": "Every move is classified automatically: brilliant, inaccuracy, mistake…",
      "live_f2": "Go back or try variations on the board with Stockfish, then return to the game with one click.",
      "live_f3": "Engine arrows with a switch, and a result card when the game ends.",
      "rep_title": "Your repertoire, generated from the position you choose",
      "rep_lead": "Play d4 e5 c4 on the board and press Generate. Lichess suggests, Stockfish rules out the dubious ones.",
      "rep_f1": "23 openings in the catalog, or start from scratch.",
      "rep_f2": "Opponents at your level: use your Lichess Elo or someone else's.",
      "rep_f3": "Every move comes with its percentage, its games and its evaluation.",
      "train_title": "40 endgames with theory",
      "train_lead": "Each endgame explains the idea, the plan and the typical mistakes, and you practice it against Stockfish.",
      "m1_t": "Classic puzzles",
      "m1_p": "No clock, with hint, solution and streak.",
      "m2_t": "Rush",
      "m2_p": "Solve as many as you can before time runs out. Each miss costs 10 seconds.",
      "m3_t": "Three lives",
      "m3_p": "You lose if time runs out or you use up all three lives first.",
      "prof_title": "A pentagon per format",
      "prof_lead": "Download your last 20 rated games of bullet, blitz, rapid and classical, and Stockfish measures each area.",
      "ax1": "Opening",
      "ax2": "Tactics",
      "ax3": "Endgames",
      "ax4": "Conversion",
      "ax5": "Defense",
      "prof_p": "Your weakest point takes you straight to the tab that trains it.",
      "play_title": "Play your way",
      "p1_t": "Against Stockfish",
      "p1_s": "From level 800 to the maximum.",
      "p2_t": "On a local network",
      "p2_s": "With a friend at your place.",
      "p3_t": "On Lichess",
      "p3_s": "Real games with clocks and Elo.",
      "p4_t": "Blindfold",
      "p4_s": "The pieces disappear. Type your moves.",
      "p5_t": "With your coach",
      "p5_s": "Watch your game live, with arrows.",
      "p6_t": "In your language",
      "p6_s": "Español, English, Português and Français.",
      "dls_title": "Download it for free",
      "dls_lead": "No account, no ads. You only need Lichess if you want to play there.",
      "file_linux": "AppImage file (64-bit)",
      "file_win": "ZIP file (64-bit)",
      "step_l1": "Give the file execute permission.",
      "step_l2": "Double-click it or run it from the terminal.",
      "step_w1": "Unzip the ZIP file.",
      "step_w2": "Open CoordsLab.exe.",
      "file_android": "APK file",
      "step_a1": "Download the APK on your phone and open it.",
      "step_a2": "If Android asks, allow the install.",
      "note": "64-bit version. On Windows a SmartScreen warning may appear because the program is not signed yet.",
      "footer": "Powered by Stockfish, chess.js and the public Lichess API."
    },
    "pt": {
      "title": "CoordsLab: download grátis para Windows e Linux",
      "desc": "Programa gratuito para analisar partidas com o Stockfish, acompanhar as transmissões do Lichess ao vivo, gerar repertórios, treinar finais e problemas e jogar no Lichess. Em espanhol, inglês, português e francês. Para Windows e Linux.",
      "lang_label": "Idioma",
      "nav_home": "CoordsLab, início",
      "nav_dl": "Downloads",
      "hero_title": "O seu laboratório de xadrez, grátis",
      "hero_lead": "Reveja partidas, crie repertórios e treine finais com o Stockfish no seu computador.",
      "dl_linux": "Baixar para Linux",
      "dl_windows": "Baixar para Windows",
      "dl_android": "Baixar para Android",
      "alt_hero": "Tela de análise do programa: tabuleiro, barra de avaliação e a revisão de uma partida com lances brilhantes marcados.",
      "alt_an": "Revisão de uma partida: o gráfico de vantagem, a precisão de cada lado e a contagem de lances brilhantes, erros e erros graves.",
      "alt_live": "Aba Ao vivo com uma rodada do London Chess Classic: tabuleiro com relógios, barra de avaliação, lances classificados e o botão para voltar à partida ao vivo.",
      "alt_rep": "Construtor de repertórios com a árvore do Gambito da Dama e a base de dados de mestres.",
      "alt_gen": "Assistente para gerar repertórios: abertura, fonte de dados, nível dos adversários, estilo e tamanho.",
      "alt_end": "Prática da posição de Lucena com a lista de finais e sua teoria à direita.",
      "alt_puz": "Modo de três vidas dos problemas do Lichess com o relógio, as vidas e o contador de resolvidos.",
      "alt_prof": "Perfil do jogador: gráfico de pentágono com abertura, tática, finais, conversão e defesa.",
      "an_title": "Cada lance com o seu veredito",
      "an_lead": "Reveja qualquer PGN com o Stockfish: lances brilhantes, erros e um gráfico da vantagem.",
      "an_p": "Guarde as revisões e comente cada lance com o botão direito.",
      "live_title": "As transmissões do Lichess, no seu tabuleiro",
      "live_lead": "Acompanhe o Campeonato Mundial e os grandes torneios lance a lance, com os relógios correndo.",
      "live_f1": "Cada lance é classificado automaticamente: brilhante, imprecisão, erro…",
      "live_f2": "Volte atrás ou teste variantes no tabuleiro com o Stockfish e retorne à partida com um clique.",
      "live_f3": "Setas do motor com interruptor e um cartão com o resultado quando a partida termina.",
      "rep_title": "O seu repertório, gerado a partir da posição que escolher",
      "rep_lead": "Jogue d4 e5 c4 no tabuleiro e clique em Gerar. O Lichess sugere, o Stockfish descarta as duvidosas.",
      "rep_f1": "23 aberturas no catálogo, ou comece do zero.",
      "rep_f2": "Adversários do seu nível: use o seu Elo do Lichess ou o de outra pessoa.",
      "rep_f3": "Cada lance traz a sua porcentagem, as suas partidas e a sua avaliação.",
      "train_title": "40 finais com teoria",
      "train_lead": "Cada final explica a ideia, o plano e os erros típicos, e é praticado contra o Stockfish.",
      "m1_t": "Problemas clássicos",
      "m1_p": "Sem relógio, com dica, solução e sequência.",
      "m2_t": "Corrida",
      "m2_p": "Resolva os que conseguir antes do tempo acabar. Cada erro custa 10 segundos.",
      "m3_t": "Três vidas",
      "m3_p": "Você perde se o tempo acabar ou se gastar as três vidas antes.",
      "prof_title": "Um pentágono por formato",
      "prof_lead": "Baixe as suas últimas 20 partidas valendo rating de bullet, blitz, rápidas e clássicas, e o Stockfish mede cada área.",
      "ax1": "Abertura",
      "ax2": "Tática",
      "ax3": "Finais",
      "ax4": "Conversão",
      "ax5": "Defesa",
      "prof_p": "O seu ponto mais fraco leva direto à aba que o treina.",
      "play_title": "Jogue do seu jeito",
      "p1_t": "Contra o Stockfish",
      "p1_s": "Do nível 800 ao máximo.",
      "p2_t": "Em rede local",
      "p2_s": "Com um amigo na sua casa.",
      "p3_t": "No Lichess",
      "p3_s": "Partidas reais com relógios e Elo.",
      "p4_t": "Às cegas",
      "p4_s": "As peças desaparecem. Digite os seus lances.",
      "p5_t": "Com o seu treinador",
      "p5_s": "Veja a sua partida ao vivo, com setas.",
      "p6_t": "No seu idioma",
      "p6_s": "Español, English, Português e Français.",
      "dls_title": "Baixe grátis",
      "dls_lead": "Sem conta nem anúncios. Você só precisa do Lichess se quiser jogar lá.",
      "file_linux": "Arquivo AppImage (64 bits)",
      "file_win": "Arquivo ZIP (64 bits)",
      "step_l1": "Dê permissão de execução ao arquivo.",
      "step_l2": "Dê um clique duplo ou execute-o pelo terminal.",
      "step_w1": "Descompacte o arquivo ZIP.",
      "step_w2": "Abra o CoordsLab.exe.",
      "file_android": "Arquivo APK",
      "step_a1": "Baixe o APK no celular e abra-o.",
      "step_a2": "Se o Android pedir, permita a instalação.",
      "note": "Versão de 64 bits. No Windows pode aparecer o aviso do SmartScreen porque o programa ainda não está assinado.",
      "footer": "Funciona com Stockfish, chess.js e a API pública do Lichess."
    },
    "fr": {
      "title": "CoordsLab : téléchargement gratuit pour Windows et Linux",
      "desc": "Programme gratuit pour analyser des parties avec Stockfish, suivre les diffusions Lichess en direct, générer des répertoires, s'entraîner aux finales et aux problèmes, et jouer sur Lichess. En espagnol, anglais, portugais et français. Pour Windows et Linux.",
      "lang_label": "Langue",
      "nav_home": "CoordsLab, accueil",
      "nav_dl": "Téléchargements",
      "hero_title": "Votre laboratoire d'échecs, gratuit",
      "hero_lead": "Revoyez des parties, construisez des répertoires et entraînez-vous aux finales avec Stockfish sur votre ordinateur.",
      "dl_linux": "Télécharger pour Linux",
      "dl_windows": "Télécharger pour Windows",
      "dl_android": "Télécharger pour Android",
      "alt_hero": "Écran d'analyse du programme : échiquier, barre d'évaluation et revue d'une partie avec des coups brillants signalés.",
      "alt_an": "Revue d'une partie : le graphique d'avantage, la précision de chaque camp et le décompte des coups brillants, erreurs et gaffes.",
      "alt_live": "Onglet En direct avec une ronde du London Chess Classic : échiquier avec pendules, barre d'évaluation, coups classés et bouton pour revenir à la partie en direct.",
      "alt_rep": "Constructeur de répertoires avec l'arbre du Gambit Dame et la base de données des maîtres.",
      "alt_gen": "Assistant de génération de répertoires : ouverture, source de données, niveau des adversaires, style et taille.",
      "alt_end": "Entraînement sur la position de Lucena avec la liste des finales et leur théorie à droite.",
      "alt_puz": "Mode trois vies des problèmes Lichess avec la pendule, les vies et le compteur de problèmes résolus.",
      "alt_prof": "Profil du joueur : graphique en pentagone avec ouverture, tactique, finales, conversion et défense.",
      "an_title": "Chaque coup avec son verdict",
      "an_lead": "Revoyez n'importe quel PGN avec Stockfish : coups brillants, erreurs et un graphique de l'avantage.",
      "an_p": "Enregistrez vos revues et commentez chaque coup d'un clic droit.",
      "live_title": "Les diffusions Lichess, sur votre échiquier",
      "live_lead": "Suivez le championnat du monde et les grands tournois coup par coup, avec les pendules qui tournent.",
      "live_f1": "Chaque coup est classé automatiquement : brillant, imprécision, erreur…",
      "live_f2": "Revenez en arrière ou testez des variantes sur l'échiquier avec Stockfish, puis retournez à la partie en un clic.",
      "live_f3": "Flèches du moteur avec interrupteur, et une carte de résultat à la fin de la partie.",
      "rep_title": "Votre répertoire, généré depuis la position de votre choix",
      "rep_lead": "Jouez d4 e5 c4 sur l'échiquier et cliquez sur Générer. Lichess propose, Stockfish écarte les coups douteux.",
      "rep_f1": "23 ouvertures au catalogue, ou partez de zéro.",
      "rep_f2": "Des adversaires de votre niveau : utilisez votre Elo Lichess ou celui d'une autre personne.",
      "rep_f3": "Chaque coup indique son pourcentage, ses parties et son évaluation.",
      "train_title": "40 finales avec théorie",
      "train_lead": "Chaque finale explique l'idée, le plan et les erreurs typiques, et se travaille contre Stockfish.",
      "m1_t": "Problèmes classiques",
      "m1_p": "Sans pendule, avec indice, solution et série.",
      "m2_t": "Course",
      "m2_p": "Résolvez-en un maximum avant la fin du temps. Chaque erreur coûte 10 secondes.",
      "m3_t": "Trois vies",
      "m3_p": "Vous perdez si le temps est écoulé ou si vous épuisez vos trois vies avant.",
      "prof_title": "Un pentagone par cadence",
      "prof_lead": "Téléchargez vos 20 dernières parties classées de bullet, blitz, rapide et classique, et Stockfish mesure chaque domaine.",
      "ax1": "Ouverture",
      "ax2": "Tactique",
      "ax3": "Finales",
      "ax4": "Conversion",
      "ax5": "Défense",
      "prof_p": "Votre point le plus faible vous mène directement à l'onglet qui l'entraîne.",
      "play_title": "Jouez comme vous voulez",
      "p1_t": "Contre Stockfish",
      "p1_s": "Du niveau 800 au maximum.",
      "p2_t": "En réseau local",
      "p2_s": "Avec un ami chez vous.",
      "p3_t": "Sur Lichess",
      "p3_s": "De vraies parties avec pendules et Elo.",
      "p4_t": "À l'aveugle",
      "p4_s": "Les pièces disparaissent. Saisissez vos coups.",
      "p5_t": "Avec votre entraîneur",
      "p5_s": "Regardez votre partie en direct, avec des flèches.",
      "p6_t": "Dans votre langue",
      "p6_s": "Español, English, Português et Français.",
      "dls_title": "Téléchargez-le gratuitement",
      "dls_lead": "Sans compte ni publicités. Vous n'avez besoin de Lichess que pour y jouer.",
      "file_linux": "Fichier AppImage (64 bits)",
      "file_win": "Fichier ZIP (64 bits)",
      "step_l1": "Donnez au fichier l'autorisation d'exécution.",
      "step_l2": "Double-cliquez dessus ou lancez-le depuis le terminal.",
      "step_w1": "Décompressez le fichier ZIP.",
      "step_w2": "Ouvrez CoordsLab.exe.",
      "file_android": "Fichier APK",
      "step_a1": "Téléchargez l'APK sur votre téléphone et ouvrez-le.",
      "step_a2": "Si Android le demande, autorisez l'installation.",
      "note": "Version 64 bits. Sous Windows, un avertissement SmartScreen peut apparaître car le programme n'est pas encore signé.",
      "footer": "Fonctionne avec Stockfish, chess.js et l'API publique de Lichess."
    }
  };

  const read = () => {
    try {
      return localStorage.getItem('lang');
    } catch {
      return null;
    }
  };
  const detect = () => {
    const saved = read();
    if (saved && saved in LANGS) return saved;
    for (const tag of navigator.languages ?? [navigator.language]) {
      const code = String(tag).slice(0, 2).toLowerCase();
      if (code in LANGS) return code;
    }
    return 'en';
  };

  const apply = (lang) => {
    const dict = DICT[lang];
    document.documentElement.lang = lang;
    document.title = dict.title;
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = dict[node.dataset.i18n];
    for (const kind of ['alt', 'label', 'content']) {
      for (const node of document.querySelectorAll(`[data-i18n-${kind}]`)) {
        const value = dict[node.getAttribute(`data-i18n-${kind}`)];
        node.setAttribute(kind === 'label' ? 'aria-label' : kind, value);
      }
    }
    document.dispatchEvent(new CustomEvent('coordslab:lang', { detail: lang }));
  };

  const select = document.getElementById('lang');
  const lang = detect();
  if (select) {
    select.replaceChildren(
      ...Object.entries(LANGS).map(([code, name]) => {
        const option = document.createElement('option');
        option.value = code;
        option.textContent = name;
        return option;
      })
    );
    select.value = lang;
    select.hidden = false;
    select.addEventListener('change', () => {
      try {
        localStorage.setItem('lang', select.value);
      } catch {
        // Storage can be blocked; the language still changes for this visit.
      }
      apply(select.value);
    });
  }
  if (lang !== 'es') apply(lang);
})();
