/**
 * Endgame catalogue. Every entry is a position (fixed `fen`, or `random` for mates where the pieces are
 * placed at random) plus a goal and the theory shown to the student.
 *
 * - The student always plays the side to move in the position.
 * - goal 'mate': checkmate the opponent. 'promote': promote a pawn while keeping the win.
 *   'draw': hold the draw (`holdMoves` moves, or until the game is drawn).
 * - Fixed positions are randomly mirrored (files) and colour-swapped so they are not memorised.
 */
export const LEVELS = [
  { id: 1, name: 'Mates básicos' },
  { id: 2, name: 'Finales de peones' },
  { id: 3, name: 'Finales de torres' },
  { id: 4, name: 'Piezas menores' },
  { id: 5, name: 'Finales de dama' },
  { id: 6, name: 'Finales prácticos' },
];

export const ENDGAMES = [
  // ---------- Level 1: basic mates ----------
  {
    id: 'kq',
    level: 1,
    title: 'Dama y rey contra rey',
    random: { pieces: ['Q'], minDtm: 9 },
    demo: '8/8/8/4k3/8/8/8/Q3K3 w - - 0 1',
    goal: 'mate',
    hint: 'Pon la dama a un salto de caballo del rey rival: lo encierra sin darle jaque.',
    theory: {
      idea: 'La dama sola no puede dar mate: necesita a su rey. Primero se arrincona al rey rival contra el borde con la dama y después se acerca el rey propio.',
      plan: [
        'Coloca la dama a un salto de caballo del rey rival: así lo encierras en una «caja» sin darle jaque.',
        'Ve reduciendo la caja con cada jugada de dama hasta que el rey rival quede pegado al borde.',
        'Acerca tu rey sin soltar el cerco: llévalo a un salto de caballo del rey rival.',
        'Da jaque mate con la dama protegida por tu rey.',
      ],
      mistakes: [
        'Ahogado: dejar al rey rival sin jugadas legales y sin jaque (son tablas).',
        'Dejar la dama pegada a su rey sin protección: te la come.',
        'Dar jaques sueltos: lo sacan de la caja y pierdes el cerco.',
      ],
      rule: 'Antes de cada jugada comprueba que el rey rival tendrá al menos una casilla libre, o que está en jaque.',
    },
  },
  {
    id: 'kr',
    level: 1,
    title: 'Torre y rey contra rey',
    random: { pieces: ['R'], minDtm: 13 },
    demo: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    goal: 'mate',
    hint: 'Corta al rey con la torre y acerca tu rey para tener la oposición.',
    theory: {
      idea: 'Con una torre el cerco se hace por filas: la torre corta al rey rival y tu rey avanza hasta ganar la oposición. Entonces cada jaque de torre lo empuja una fila más hacia el borde.',
      plan: [
        'Corta al rey rival con la torre: colócala en una fila o columna lejos de su alcance para que no pueda cruzarla.',
        'Acerca tu rey hasta quedar en oposición con el rey rival (frente a frente, con una casilla en medio).',
        'Con la oposición, da jaque con la torre: el rey rival retrocede una fila. Repite.',
        'Cuando esté en el borde y en oposición, el jaque de torre es mate.',
      ],
      mistakes: [
        'Poner la torre a una casilla de su rey sin protegerla: te la come.',
        'Dar jaques sin tener la oposición: no ganas terreno.',
        'Ahogado en el borde.',
      ],
      rule: 'Rey en oposición + jaque de torre en la fila del borde = mate. La torre siempre lejos de su rey.',
    },
  },
  {
    id: 'krr',
    level: 1,
    title: 'Dos torres contra rey (la escalera)',
    random: { pieces: ['R', 'R'], minDtm: 5 },
    demo: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1',
    goal: 'mate',
    hint: 'Una torre da jaque y la otra corta la fila siguiente: jaque, jaque, mate.',
    theory: {
      idea: 'Dos torres dan mate solas, sin ayuda del rey, con la «escalera»: cada torre da jaque en una fila distinta y empuja al rey rival hacia el borde.',
      plan: [
        'Da jaque con una torre en la fila (o columna) del rey rival.',
        'Con la otra torre da jaque en la fila siguiente, más cerca del borde: el rey rival retrocede.',
        'Alterna las dos torres como si subieras una escalera, siempre una fila más allá.',
        'Cuando el rey llegue al borde, el último jaque es mate.',
      ],
      mistakes: [
        'Poner una torre pegada a su rey sin protección: la pierdes.',
        'Dejar las dos torres en la misma fila: pierdes el ritmo y el rey escapa.',
      ],
      rule: 'Escalera: jaque, jaque, mate. Las torres en filas distintas y alejadas del rey rival.',
    },
  },
  {
    id: 'kbb',
    level: 1,
    title: 'Dos alfiles y rey contra rey',
    random: { pieces: ['B', 'B'], minDtm: 8 },
    demo: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
    goal: 'mate',
    hint: 'Pon los alfiles en diagonales contiguas y avanza con tu rey detrás.',
    theory: {
      idea: 'Dos alfiles de casillas de distinto color cubren diagonales vecinas y forman un muro que empuja al rey rival hacia una esquina. Tu rey los acompaña y da el mate.',
      plan: [
        'Coloca los alfiles en diagonales contiguas: el rey rival no puede cruzar el muro.',
        'Avanza el muro y acerca tu rey: el rey rival se ve empujado hacia el borde y luego hacia la esquina.',
        'Cuando esté en la esquina, con tu rey cerca, un alfil da el jaque mate.',
      ],
      mistakes: [
        'Dejar un alfil al alcance de su rey sin protección.',
        'Ahogado en la esquina.',
        'Mover los alfiles lejos del rey: se rompe el muro.',
      ],
      rule: 'Los alfiles trabajan en pareja, en diagonales contiguas, y el rey los acompaña. Siempre hay mate en 19 jugadas como máximo.',
    },
  },
  {
    id: 'kbn',
    level: 1,
    title: 'Alfil, caballo y rey contra rey',
    random: { pieces: ['B', 'N'], minDtm: 15 },
    demo: '8/8/8/4k3/8/8/8/2B1K1N1 w - - 0 1',
    goal: 'mate',
    hint: 'El mate solo se da en una esquina del color de tu alfil: lleva allí al rey rival.',
    theory: {
      idea: 'Es el mate más difícil. Solo se puede dar en una de las dos esquinas del color de casillas de tu alfil. Si el rey rival huye a la esquina contraria, hay que llevarlo a la correcta.',
      plan: [
        'Averigua el color de casillas de tu alfil: ese es el color de las esquinas donde habrá mate.',
        'Encierra al rey rival entre alfil, caballo y rey, y empújalo hacia el borde.',
        'Si va hacia la esquina del color contrario, usa el caballo en una maniobra en forma de «W» para llevarlo a la esquina buena.',
        'Mate en la esquina del color del alfil.',
      ],
      mistakes: [
        'Empujarlo a la esquina del color equivocado: ahí se escapa.',
        'Dejar el caballo o el alfil sin protección junto a su rey.',
      ],
      rule: 'Solo hay mate en las esquinas del color de tu alfil. Máximo 33 jugadas.',
    },
  },
  {
    id: 'knn',
    level: 1,
    title: 'Dos caballos contra rey (no hay mate forzado)',
    random: { pieces: ['N', 'N'], expect: 'draw' },
    demo: '8/8/8/4k3/8/8/8/1N2K1N1 w - - 0 1',
    goal: 'draw',
    holdMoves: 12,
    hint: 'No hay mate forzado: solo evita perder los caballos y comprueba la teoría.',
    theory: {
      idea: 'Dos caballos y el rey no pueden forzar el mate contra un rey que juegue bien: el mate solo ocurre si el rival se equivoca. Por eso es un final de tablas.',
      plan: [
        'En esta práctica no hay mate que forzar: acércate al rey rival e inténtalo.',
        'Comprueba que, jugando bien, el rival siempre se escapa. Mantén los caballos protegidos.',
        'Si el rival tuviera además un peón, la situación cambia y a veces sí se gana (es una excepción famosa).',
      ],
      mistakes: [
        'Contar con el mate forzado: no existe contra la mejor defensa.',
        'Dejar un caballo sin defender: acabas en rey y caballo contra rey, otras tablas.',
      ],
      rule: 'Dos caballos no dan mate forzado. Si el rival juega bien, son tablas.',
    },
  },

  // ---------- Level 2: pawn endings ----------
  {
    id: 'opposition',
    level: 2,
    title: 'Oposición directa',
    fen: '8/4k3/8/8/4PK2/8/8/8 w - - 0 1',
    goal: 'promote',
    hint: 'Lleva tu rey delante del peón para quedar en oposición con el rey rival.',
    theory: {
      idea: 'Dos reyes están en oposición cuando quedan en la misma columna con una casilla entre ellos. El bando al que NO le toca mover tiene la oposición: el otro rey tiene que ceder terreno.',
      plan: [
        'Pon tu rey delante del peón y busca la oposición con jugadas de rey. No empujes el peón todavía.',
        'Cuando el rey rival tenga que apartarse, entra con tu rey a la 6ª fila, por delante del peón.',
        'Con el rey en la 6ª fila delante del peón, empuja y corona.',
      ],
      mistakes: [
        'Empujar el peón demasiado pronto: el rey rival se pone delante y hace tablas.',
        'Mover el rey hacia un lado y perder la oposición.',
      ],
      rule: 'Rey delante del peón y con la oposición: ganas. Quien tiene que mover frente al otro rey, cede.',
    },
  },
  {
    id: 'distant-opposition',
    level: 2,
    title: 'Oposición a distancia',
    fen: '8/4k3/8/8/8/8/4PK2/8 w - - 0 1',
    goal: 'promote',
    hint: 'Lleva tu rey a la misma columna que el rey rival, con 3 casillas entre ambos.',
    theory: {
      idea: 'La oposición también existe de lejos: los reyes en la misma columna con un número impar de casillas entre ellos (3 o 5). Quien tiene la oposición a distancia suele ganar después la oposición directa.',
      plan: [
        'Cuenta las casillas entre los reyes en la misma columna: si el número es impar y no te toca mover, la tienes.',
        'Si aún no la tienes, mueve el rey a la columna del rey rival para conseguirla (aquí, Re3).',
        'Cuando el rival se acerque, mantén la oposición con jugadas paralelas hasta ganar la oposición directa.',
      ],
      mistakes: [
        'Acercar el rey sin contar: si pierdes la oposición lejana, pierdes también la directa.',
        'Empujar el peón con prisa: el rey rival lo bloquea y empata.',
      ],
      rule: 'Número impar de casillas entre los reyes y no te toca mover: tienes la oposición.',
    },
  },
  {
    id: 'square',
    level: 2,
    title: 'Regla del cuadrado',
    fen: '8/8/8/6k1/1P6/8/8/7K w - - 0 1',
    goal: 'promote',
    hint: 'Dibuja el cuadrado desde el peón hasta su casilla de coronación: el rey rival queda fuera.',
    theory: {
      idea: 'Para saber si un rey alcanza a un peón libre, se dibuja un cuadrado con un lado desde el peón hasta su casilla de coronación. Si el rey rival, al mover, puede entrar en el cuadrado, lo alcanza; si no, el peón corona.',
      plan: [
        'Cuenta las casillas desde el peón hasta la 8ª fila: ese es el lado del cuadrado (peón en b4: lado de 4).',
        'Comprueba si el rey rival, con el turno que tenga, puede entrar en el cuadrado.',
        'Si no puede, empuja el peón sin dudar hasta coronar.',
      ],
      mistakes: [
        'Calcular mal el cuadrado: el turno importa, y un peón en la 2ª fila avanza dos casillas.',
        'Dudar y mover el rey cuando el peón corona solo.',
      ],
      rule: 'Si el rey rival no puede entrar en el cuadrado con su jugada, el peón corona.',
    },
  },
  {
    id: 'key-squares',
    level: 2,
    title: 'Rey y peón contra rey: casillas clave',
    fen: '4k3/8/8/3K4/4P3/8/8/8 w - - 0 1',
    goal: 'promote',
    hint: 'El peón está en la 4ª fila: las casillas clave están dos filas por delante (d6, e6, f6).',
    theory: {
      idea: 'Cada peón tiene unas casillas clave: si tu rey las alcanza, ganas aunque el rival juegue bien. Con el peón en la 4ª fila o antes, las casillas clave son las tres que están dos filas por delante del peón.',
      plan: [
        'Localiza las casillas clave de tu peón (con peón en e4: d6, e6 y f6).',
        'Lleva el rey a una casilla clave con jugadas que el rival no pueda impedir.',
        'Una vez en la casilla clave, avanza el peón apoyado por el rey y corona.',
      ],
      mistakes: [
        'Empujar el peón sin llevar antes el rey a las casillas clave.',
        'Llevar el rey a un lado del peón sin acercarse a las casillas clave.',
      ],
      rule: 'Rey en una casilla clave = victoria, sea cual sea el turno.',
    },
  },
  {
    id: 'rook-pawn',
    level: 2,
    title: 'Peón de torre: la esquina empata',
    fen: '7k/8/5K1P/8/8/8/8/8 b - - 0 1',
    goal: 'draw',
    holdMoves: 12,
    hint: 'Quédate cerca de la esquina de coronación: el ahogado es tu defensa.',
    theory: {
      idea: 'Con un peón de torre (columnas a y h), el rey defensor que llega a la esquina de coronación hace tablas: el rey atacante no tiene sitio para ayudar a su peón y el ahogado salva al defensor.',
      plan: [
        'Defensor: lleva tu rey a la esquina de coronación (h8 contra un peón h) o quédate en ella.',
        'Muévete entre la esquina y la casilla vecina sin dejar que el rey atacante se coloque delante del peón.',
        'Si el rey atacante entra en la casilla junto a la esquina, busca el ahogado.',
      ],
      mistakes: [
        'Salir de la esquina y dejar que el rey rival llegue delante del peón.',
        'Olvidar que el ahogado es tu mejor defensa.',
      ],
      rule: 'Contra un peón de torre, el rey defensor en la esquina de coronación empata.',
    },
  },
  {
    id: 'bishop-pawn',
    level: 2,
    title: 'Peón de alfil: rey delante y cuidado con el ahogado',
    fen: '6k1/8/5K2/5P2/8/8/8/8 w - - 0 1',
    goal: 'promote',
    hint: 'Tu rey ya va por delante del peón: avanza con él, sin ahogar al rival.',
    theory: {
      idea: 'Con tu rey en la 6ª fila, por delante de tu peón, ganas aunque el rival tenga el turno (salvo con peón de torre). Cuando el peón llega a la 7ª fila hay que cuidar el ahogado.',
      plan: [
        'Mantén el rey por delante del peón, en la 6ª fila o más allá.',
        'Avanza con el rey y el peón a la vez: el rey despeja el camino y el peón corona.',
        'Antes de cada jugada, comprueba que el rey rival tenga una casilla libre: si no la tiene y no hay jaque, es ahogado.',
      ],
      mistakes: [
        'Empujar el peón con el rey detrás: el rey rival bloquea y hace tablas.',
        'Ahogar al rey rival con el peón en la 7ª fila.',
      ],
      rule: 'Rey en 6ª por delante del peón gana. Siempre cuenta las casillas libres del rey rival.',
    },
  },
  {
    id: 'flanking',
    level: 2,
    title: 'Casillas correspondientes y penetración del rey',
    fen: '8/3k4/3p4/3P4/8/2K5/8/8 w - - 0 1',
    goal: 'promote',
    hint: 'Con los peones bloqueados, la única victoria es rodear por el flanco: Rb4.',
    theory: {
      idea: 'Con los peones bloqueados, la victoria depende de que el rey penetre en el campo rival por un flanco. A cada casilla del rey propio le corresponde una casilla del rey rival: quien se queda sin jugada útil, cede.',
      plan: [
        'Con los peones bloqueados, no hay nada que empujar: se juega con el rey.',
        'Elige un flanco y lleva el rey hacia él (aquí, hacia la columna b) mientras el rey rival está atado a defender su peón.',
        'Entra por detrás de los peones rivales y captura el peón que no se puede defender.',
      ],
      mistakes: [
        'Mover el rey hacia el centro y quedarte en tablas.',
        'Perder tiempo: el turno decide quién tiene que ceder.',
      ],
      rule: 'Rodea por el flanco: el rey rival no puede defender a la vez el peón y la entrada.',
    },
  },
  {
    id: 'protected-passed',
    level: 2,
    title: 'Peón pasado protegido',
    fen: '8/8/8/2kP4/4P3/8/8/4K3 w - - 0 1',
    goal: 'promote',
    hint: 'Tu peón d5 está protegido por e4: deja que ate al rey rival y lleva tu rey al otro flanco.',
    theory: {
      idea: 'Un peón pasado protegido (apoyado por otro peón) no se puede capturar y obliga al rey rival a quedarse a su lado. Eso deja a tu rey libre para entrar por el otro flanco.',
      plan: [
        'Mantén el peón pasado protegido: no lo muevas si no es necesario.',
        'Mientras el rey rival esté atado al peón, lleva tu rey hacia el otro flanco.',
        'Entra con el rey, ataca los peones rivales o crea un segundo peón pasado y gana por sobrecarga.',
      ],
      mistakes: [
        'Empujar el peón pasado y perder el apoyo de su compañero.',
        'Llevar tu rey junto al peón pasado: sin necesidad, solo estorba.',
      ],
      rule: 'El peón pasado protegido ata al rey rival: usa tu rey en el otro flanco.',
    },
  },
  {
    id: 'majority',
    level: 2,
    title: 'Mayoría de peones',
    fen: '6k1/6pp/8/8/8/8/5PPP/6K1 w - - 0 1',
    goal: 'promote',
    hint: 'Tienes 3 peones contra 2: avanza el rey y los peones para crear un peón pasado.',
    theory: {
      idea: 'Una mayoría de peones (aquí 3 contra 2 en el mismo flanco) permite crear un peón pasado: un peón que ya no tiene peones rivales que lo detengan.',
      plan: [
        'Acerca el rey a los peones: el rey activo es esencial en el final.',
        'Avanza los peones de la mayoría de forma ordenada y cambia un par para dejar un peón sin pareja.',
        'Ese peón pasado se avanza apoyado por el rey hasta coronar.',
      ],
      mistakes: [
        'Avanzar peones sin el rey: se quedan débiles.',
        'Cambiar peones de forma que desaparezca la mayoría.',
      ],
      rule: 'La mayoría crea el peón pasado. Rey activo + peón pasado = victoria.',
    },
  },
  {
    id: 'zugzwang',
    level: 2,
    title: 'Zugzwang: pasar el turno al rival',
    fen: '4k3/8/3p4/3P4/3K4/8/8/8 w - - 0 1',
    goal: 'promote',
    hint: 'Con los peones bloqueados, la única jugada que gana es Rc4: deja al rey negro sin jugadas útiles.',
    theory: {
      idea: 'Zugzwang es cuando cualquier jugada del rival empeora su posición, pero no poder pasar le obliga a mover. En finales de peones bloqueados, ganas llevando tu rey a la casilla desde la que el rey rival tiene que ceder.',
      plan: [
        'Con los peones bloqueados no hay nada que empujar: calcula qué casillas debe vigilar el rey rival.',
        'Busca la casilla de rey desde la que, al tocarle mover, el rey rival tiene que abandonar su puesto (aquí, Rc4).',
        'Cuando ceda, entra por el flanco, captura el peón y corona.',
      ],
      mistakes: [
        'Jugar la oposición «de manual» (Rd3, Re4...): entregas el turno y el final queda en tablas.',
        'Mover sin calcular quién tendrá que ceder.',
      ],
      rule: 'En un zugzwang, ganas el tiempo: busca la casilla que deja al rival sin jugadas útiles.',
    },
  },

  // ---------- Level 3: rook endings ----------
  {
    id: 'lucena',
    level: 3,
    title: 'Posición de Lucena',
    fens: ['3K1k2/3P4/8/8/8/8/r7/4R3 w - - 0 1'],
    goal: 'promote',
    hint: 'Primero corta al rey rival con tu torre y construye el puente: lleva la torre a la 4ª fila.',
    theory: {
      idea: 'Es la posición ganadora más importante de torre y peón contra torre: el peón está en la 7ª fila, tu rey delante de él y el rey rival cortado por tu torre. Para coronar hay que sacar el rey de la casilla de coronación y protegerlo de los jaques con un «puente».',
      plan: [
        'Corta al rey rival con tu torre: queda sin acceso a la columna del peón.',
        'Lleva la torre a la 4ª fila (Te4): será el puente.',
        'Saca tu rey por el lado contrario al rey rival y deja que la torre rival dé jaques.',
        'Cuando llegue el jaque, interpón la torre en la 4ª fila: protege a tu rey. Después avanza el peón y corona.',
      ],
      mistakes: [
        'Empujar el peón sin construir el puente: los jaques de la torre rival dan tablas.',
        'Dejar que el rey rival se acerque al peón.',
      ],
      rule: 'Lucena: corta al rey, construye el puente en la 4ª fila y corona.',
    },
  },
  {
    id: 'bridge',
    level: 3,
    title: 'El puente (continuación de Lucena)',
    fens: ['3K1k2/3P4/8/8/4R3/8/3r4/8 w - - 0 1'],
    goal: 'promote',
    hint: 'Tu torre ya está en la 4ª fila: saca el rey y usa la torre para interponerte ante los jaques.',
    theory: {
      idea: 'El puente es la maniobra que protege a tu rey de los jaques en la posición de Lucena: tu torre se coloca en la 4ª fila y se interpone en cuanto la torre rival da jaque.',
      plan: [
        'Con la torre ya en la 4ª fila, saca el rey de la casilla de coronación.',
        'Si la torre rival da jaque desde la columna o la fila, interpón tu torre en la 4ª fila (el puente).',
        'Cuando el jaque está bloqueado, el peón avanza y corona.',
      ],
      mistakes: [
        'Mover el rey hacia el lado donde la torre rival puede dar jaques seguidos.',
        'Quitar la torre de la 4ª fila: se rompe el puente.',
      ],
      rule: 'El puente: la torre en la 4ª fila se interpone ante el jaque y deja salir al rey.',
    },
  },
  {
    id: 'philidor',
    level: 3,
    title: 'Posición de Philidor (la defensa)',
    fens: ['4k3/8/r7/4PK2/8/8/8/4R3 b - - 0 1', '4k3/8/r7/3KP3/8/8/8/4R3 b - - 0 1'],
    goal: 'draw',
    holdMoves: 14,
    hint: 'Mantén la torre en la 6ª fila: así el rey rival no puede avanzar.',
    theory: {
      idea: 'La defensa de Philidor es la forma estándar de hacer tablas en torre y peón contra torre: con la torre en la 3ª fila de tu lado (la 6ª para las negras) impides que el rey rival avance, y cuando el peón llega a esa fila sueltas la torre y das jaques por detrás.',
      plan: [
        'Pon tu torre en la 6ª fila (tu 3ª): el rey rival no puede cruzarla.',
        'Mantén tu rey delante del peón, en la última fila.',
        'Cuando el peón avance a la 6ª fila, lleva la torre a la fila contraria y da jaques desde lejos.',
        'El rey rival no encuentra refugio contra los jaques: tablas.',
      ],
      mistakes: [
        'Dejar la torre pasiva en la última fila demasiado pronto.',
        'Salir con el rey de la columna del peón.',
      ],
      rule: 'Philidor: torre en tu 3ª fila; cuando el peón la cruce, jaques por detrás.',
    },
  },
  {
    id: 'philidor-checks',
    level: 3,
    title: 'Philidor: jaques por detrás',
    fens: ['3k4/8/4P3/5K2/8/8/r7/4R3 b - - 0 1', '4k3/8/4P3/5K2/8/8/r7/4R3 b - - 0 1'],
    goal: 'draw',
    holdMoves: 14,
    hint: 'El peón ya está en la 6ª: da jaques con la torre desde lejos, sin parar.',
    theory: {
      idea: 'Cuando el peón rival ya está en la 6ª fila, la defensa en la 3ª fila deja de servir. La torre debe ir al extremo contrario del tablero y dar jaques por detrás sin parar: el rey rival no puede esconderse.',
      plan: [
        'Lleva la torre lo más lejos posible del rey rival, a la fila de atrás.',
        'Da jaques sin parar desde lejos: así el rey rival no puede esconderse.',
        'Mantén tu rey cerca del peón para que no pueda avanzar a la 7ª con apoyo.',
      ],
      mistakes: [
        'Dar jaques de cerca: el rey rival se esconde junto a su torre.',
        'Dejar que el rey rival avance con el peón sin dar los jaques.',
      ],
      rule: 'Contra el peón en 6ª: torre lejos y jaques por detrás.',
    },
  },
  {
    id: 'rook-vs-pawn',
    level: 3,
    title: 'Torre contra peón avanzado',
    fens: ['8/8/8/8/8/2K5/p1R5/1k6 w - - 0 1'],
    goal: 'capture',
    hint: 'Un jaque de torre protegida por el rey fuerza la jugada del rey rival: Tb2+.',
    theory: {
      idea: 'Una torre normalmente gana a un peón avanzado si tu rey está cerca. El truco es usar jaques y clavadas para capturar el peón antes de que corone.',
      plan: [
        'Calcula si el peón corona antes de que puedas capturarlo.',
        'Usa un jaque de torre protegida por el rey: obliga al rey rival a una casilla concreta y gana un tiempo (aquí, Tb2+).',
        'Captura el peón: torre y rey ganan solos contra el rey.',
      ],
      mistakes: [
        'Mover el rey sin forzar al rival: el peón corona.',
        'Dar jaques sueltos que alejan tu torre del peón.',
      ],
      rule: 'Contra un peón en la 7ª, un jaque protegido gana el tiempo que necesitas.',
    },
  },
  {
    id: 'rook-vs-pawn-check',
    level: 3,
    title: 'Torre contra peón: el jaque del peón',
    fens: ['8/8/8/8/8/5k2/6p1/R6K w - - 0 1'],
    goal: 'capture',
    hint: 'Tu rey está en jaque del peón: sal del jaque por la casilla que apoya a tu torre.',
    theory: {
      idea: 'Cuando el peón rival está en la 7ª y da jaque a tu rey en la esquina, hay que salir del jaque de la forma que mantenga el ataque contra el peón. Después, torre y rey lo capturan.',
      plan: [
        'Sal del jaque con el rey hacia la casilla que más ayuda a tu torre.',
        'Con tu rey cerca del peón, tu torre controla la casilla de coronación.',
        'Captura el peón con la torre o con el rey.',
      ],
      mistakes: [
        'Elegir la casilla de salida equivocada: el peón corona con jaque.',
        'Retrasar la captura: el rey rival acude a defender el peón.',
      ],
      rule: 'Sal del jaque hacia la casilla que apoya a la torre y captura el peón.',
    },
  },
  {
    id: 'rook-vs-knight',
    level: 3,
    title: 'Torre contra caballo: tablas',
    fens: ['8/8/3k4/8/8/3n4/8/R3K3 w - - 0 1'],
    goal: 'draw',
    holdMoves: 12,
    hint: 'No hay victoria forzada: evita que el caballo dé horquilla a tu rey y torre.',
    theory: {
      idea: 'Una torre contra un caballo (o un alfil) sin peones es tablas: la pieza menor se defiende. La torre solo gana si el rival se equivoca y deja su pieza clavada o aislada de su rey.',
      plan: [
        'No intentes ganar a la fuerza: busca que la pieza rival quede lejos de su rey.',
        'Evita las horquillas de caballo contra rey y torre.',
        'Si el rival se descuida, aprovecha las clavadas con tu torre.',
      ],
      mistakes: [
        'Colocar la torre donde el caballo pueda dar jaque y horquilla a la vez.',
        'Dejar tu rey lejos de tu torre.',
      ],
      rule: 'Torre contra una pieza menor, sin peones: tablas con buena defensa.',
    },
  },
  {
    id: 'rook-vs-bishop',
    level: 3,
    title: 'Torre contra alfil: tablas',
    fens: ['8/8/3k4/8/8/4b3/8/R3K3 w - - 0 1'],
    goal: 'draw',
    holdMoves: 12,
    hint: 'No hay victoria forzada: cuida las clavadas y los jaques del alfil.',
    theory: {
      idea: 'Torre contra alfil, sin peones, también es tablas. El alfil, protegido por su rey, está a salvo; el peligro para el defensor es una clavada a lo largo de una columna o fila.',
      plan: [
        'Intenta clavar el alfil contra el rey con tu torre.',
        'Mantén tu rey cerca de tu torre para que el alfil no la ataque con jaques.',
        'Si el defensor mantiene el alfil junto a su rey, acepta las tablas.',
      ],
      mistakes: [
        'Perder la torre por un jaque doble del alfil.',
        'Dejar que el rey rival se escape con el alfil de las clavadas.',
      ],
      rule: 'Torre contra alfil: tablas, salvo clavada del alfil.',
    },
  },
  {
    id: 'rook-pawn-active',
    level: 3,
    title: 'Torre activa: peón de torre contra torre',
    fens: ['7r/5k2/8/8/P7/8/8/R3K3 w - - 0 1'],
    goal: 'draw',
    holdMoves: 14,
    hint: 'Tu torre ya está detrás del peón; aun así el rey rival llega a tiempo: no cambies de plan sin necesidad.',
    theory: {
      idea: 'En finales de torre con un solo peón de torre, el defensor con la torre activa y el rey cerca de la columna del peón suele salvarse. Es un final donde el bando fuerte rara vez gana.',
      plan: [
        'Coloca la torre detrás del peón (regla de Tarrasch): protege y apoya su avance.',
        'No cambies las torres si eso deja rey y peón contra rey en tablas.',
        'Si el defensor mantiene la torre activa, acepta las tablas.',
      ],
      mistakes: [
        'Avanzar el peón sin ayuda del rey: la torre rival lo ataca por detrás.',
        'Cambiar torres sin calcular el final de peones.',
      ],
      rule: 'Torre detrás del peón, pero el peón de torre solo, rara vez gana.',
    },
  },
  {
    id: 'rook-bishop-vs-rook',
    level: 3,
    title: 'Torre y alfil contra torre: la defensa',
    fens: ['8/8/3k4/8/8/3r4/8/R2BK3 b - - 0 1'],
    goal: 'draw',
    holdMoves: 14,
    hint: 'Mantén tu rey cerca de tu torre y evita las clavadas.',
    theory: {
      idea: 'Torre y alfil contra torre es un final de tablas con la defensa correcta. El bando con la pieza de más necesita clavar o atrapar al rey rival en el borde; el defensor se salva si su rey y su torre trabajan juntos.',
      plan: [
        'Mantén el rey cerca de la torre y lejos de los bordes.',
        'Evita las clavadas y las horquillas: la torre y el alfil rivales colaboran.',
        'Da jaques desde lejos y busca la repetición de posiciones.',
      ],
      mistakes: [
        'Dejar el rey atrapado en el borde.',
        'Perder la torre en una clavada del alfil.',
      ],
      rule: 'Torre y alfil contra torre: defensa activa y rey cerca de la torre = tablas.',
    },
  },

  // ---------- Level 4: minor pieces ----------
  {
    id: 'wrong-bishop',
    level: 4,
    title: 'Alfil y peón de torre: color equivocado',
    fens: ['7k/8/5K1P/8/8/8/8/5B2 b - - 0 1'],
    goal: 'draw',
    holdMoves: 12,
    hint: 'Quédate en la esquina de coronación: el alfil de casillas claras no controla h8.',
    theory: {
      idea: 'Con un peón de torre, si el alfil no controla la casilla de coronación (h8 es una casilla oscura y aquí el alfil es de casillas claras) el rey defensor en la esquina hace tablas. El rey atacante no puede expulsarlo y el ahogado salva al defensor.',
      plan: [
        'Defensor: lleva tu rey a la esquina de coronación y quédate allí.',
        'El alfil no controla la casilla de coronación, así que no pueden echarte de la esquina.',
        'Muévete entre la esquina y la casilla vecina y busca el ahogado.',
      ],
      mistakes: [
        'Salir de la esquina: el rey rival se pone delante del peón y gana.',
        'Olvidar que el ahogado es tu mejor defensa.',
      ],
      rule: 'Alfil de color equivocado + peón de torre: el rey en la esquina de coronación empata.',
    },
  },
  {
    id: 'right-bishop',
    level: 4,
    title: 'Alfil y peón de torre: color correcto',
    fens: ['7k/8/5K1P/8/8/8/8/6B1 w - - 0 1'],
    goal: 'promote',
    hint: 'Tu alfil sí controla h8: expulsa al rey rival de la esquina con jaques de alfil.',
    theory: {
      idea: 'Con el alfil que controla la casilla de coronación del peón de torre ganas: el rey rival no puede esconderse en la esquina, porque el alfil la ataca.',
      plan: [
        'Comprueba que el alfil es del color de la casilla de coronación.',
        'Usa el alfil para quitar casillas al rey rival y expulsarlo de la esquina.',
        'Avanza el peón con apoyo del rey y corona.',
      ],
      mistakes: [
        'Dejar al rey rival sin casillas: ahogado.',
        'Empujar el peón sin expulsar antes al rey de la esquina.',
      ],
      rule: 'Si el alfil controla la casilla de coronación, el peón de torre gana.',
    },
  },
  {
    id: 'opposite-bishops',
    level: 4,
    title: 'Alfiles de distinto color: casi siempre tablas',
    fens: ['8/5k2/8/3b4/8/3P4/3B3K/8 b - - 0 1'],
    goal: 'draw',
    holdMoves: 14,
    hint: 'Pon tu alfil en la diagonal larga y bloquea con el rey.',
    theory: {
      idea: 'Con alfiles de casillas de distinto color, aunque el rival tenga un peón o dos de ventaja, el bando débil suele hacer tablas: cada alfil ataca casillas que el otro no controla y el peón no puede avanzar con seguridad.',
      plan: [
        'Coloca tu alfil en una diagonal que controle la casilla de coronación o bloquee al peón.',
        'Mantén tu rey delante del peón, bloqueándolo.',
        'No dejes que el rival tenga dos peones pasados conectados.',
      ],
      mistakes: [
        'Cambiar tu alfil por otra pieza: el final con alfiles opuestos es tu salvación.',
        'Dejar que el alfil rival ocupe la diagonal que protege a su peón.',
      ],
      rule: 'Alfiles de distinto color: bloquea con el rey y con el alfil; son tablas.',
    },
  },
  {
    id: 'bishop-vs-knight',
    level: 4,
    title: 'Alfil contra caballo',
    fens: ['8/8/4k3/8/3n4/8/8/4KB2 w - - 0 1', '8/8/3k4/8/3b4/8/3N4/4K3 w - - 0 1'],
    goal: 'draw',
    holdMoves: 12,
    hint: 'Sin peones es tablas: evita que una horquilla gane tu pieza.',
    theory: {
      idea: 'Alfil contra caballo, sin peones, es un final de tablas. Con peones el alfil suele ser mejor si hay peones en ambos flancos; el caballo prefiere posiciones cerradas con peones bloqueados.',
      plan: [
        'Sin peones no hay forma de ganar: cuida tu pieza y tu rey.',
        'El alfil debe vigilar las horquillas de caballo; el caballo, las clavadas del alfil.',
        'Si el rival se equivoca, aprovecha la horquilla o la clavada.',
      ],
      mistakes: [
        'Dejar el caballo en el borde del tablero: pierde movilidad.',
        'Dejar al alfil clavado contra el rey.',
      ],
      rule: 'Alfil contra caballo: tablas sin peones; con peones en ambos flancos, mejor el alfil.',
    },
  },
  {
    id: 'knight-vs-pawn',
    level: 4,
    title: 'Caballo contra peón de torre en 7ª',
    fens: ['8/8/8/8/1N6/2K5/p7/2k5 w - - 0 1'],
    goal: 'capture',
    hint: 'Captura el peón cuanto antes: Cxa2+ o Cc2.',
    theory: {
      idea: 'Un caballo con su rey cerca captura el peón de torre en la 7ª fila. Se llega a rey y caballo contra rey, que son tablas, pero evitaste que el peón corone y pierdas.',
      plan: [
        'Cuenta cuántas jugadas necesita el peón para coronar.',
        'Con el caballo y el rey cerca, captura el peón antes de que corone.',
        'No te precipites con el rey: el peón corona si lo dejas.',
      ],
      mistakes: [
        'Mover el rey sin atacar al peón: corona.',
        'Dejar el caballo en una casilla donde el rey rival lo ataque.',
      ],
      rule: 'Caballo con rey cerca: captura el peón de torre en la 7ª antes de que corone.',
    },
  },
  {
    id: 'knight-pawn',
    level: 4,
    title: 'Caballo y peón contra rey',
    fens: ['8/8/4k3/8/3PK3/8/8/6N1 w - - 0 1'],
    goal: 'promote',
    hint: 'Usa el rey y el caballo juntos: el rey delante del peón y el caballo cubriendo casillas clave.',
    theory: {
      idea: 'Con caballo y peón contra rey, tu rey y tu caballo protegen el peón mientras avanza. El caballo cubre las casillas que el rey rival necesitaría para frenar el peón.',
      plan: [
        'Lleva el rey delante del peón y busca la oposición.',
        'Usa el caballo para controlar las casillas por delante del peón y proteger al peón.',
        'Avanza el peón con apoyo del rey y del caballo; en la 7ª fila cuida el ahogado.',
      ],
      mistakes: [
        'Alejar el caballo del peón: sin apoyo, el rey rival lo ataca.',
        'Empujar el peón sin la protección del rey.',
      ],
      rule: 'Rey, caballo y peón van juntos: el caballo cubre casillas que el rey rival necesita.',
    },
  },
  {
    id: 'knight-rook-pawn',
    level: 4,
    title: 'Caballo y peón de torre contra rey',
    fens: ['7k/8/6KP/8/8/8/8/6N1 w - - 0 1', '8/6k1/8/6KP/8/8/8/6N1 w - - 0 1'],
    goal: 'promote',
    hint: 'Con el caballo, el peón de torre sí gana: evita el ahogado en la esquina.',
    theory: {
      idea: 'Con un peón de torre, el caballo sí gana aunque el rey rival se meta en la esquina: el caballo controla casillas de coronación y rompe el ahogado que salva al defensor sin pieza.',
      plan: [
        'Mantén tu rey delante del peón y acércate al rey rival.',
        'Usa el caballo para ceder casillas al rey rival y evitar el ahogado.',
        'Avanza el peón y corona.',
      ],
      mistakes: [
        'Dar un ahogado sin querer: el rey rival se queda sin jugadas y son tablas.',
        'Dejar el caballo lejos del peón.',
      ],
      rule: 'El caballo es la pieza que evita el ahogado: úsalo para dar casillas al rey rival.',
    },
  },

  // ---------- Level 5: queen endings ----------
  {
    id: 'queen-vs-pawn-draw',
    level: 5,
    title: 'Dama contra peón en 7ª: peón de alfil o de torre',
    fens: [
      'K7/8/8/8/8/8/1kp5/6Q1 w - - 0 1',
      'K7/8/8/8/8/8/pk6/6Q1 w - - 0 1',
      'K7/8/8/8/3Q4/8/5pk1/8 w - - 0 1',
      'K7/8/8/8/3Q4/8/6kp/8 w - - 0 1',
    ],
    goal: 'draw',
    holdMoves: 12,
    hint: 'Con tu rey lejos y el defensor junto al peón, el ahogado impide ganar.',
    theory: {
      idea: 'La dama suele ganar al peón en la 7ª, pero con un peón de alfil o de torre y el rey defensor al lado del peón, el defensor se salva por ahogado si el rey atacante está lejos.',
      plan: [
        'Fuerza al rey rival a bloquear su peón con jaques de dama.',
        'Acerca tu rey mientras el rival bloquea; si tu rey está lejos, no llegarás a tiempo.',
        'Cuando hay peón de alfil o de torre, el ahogado lo salva: son tablas.',
      ],
      mistakes: [
        'Dar jaques que dejan al rey rival ahogado.',
        'Dejar que el peón corone por falta de atención.',
      ],
      rule: 'Dama contra peón de alfil o de torre en la 7ª con rey rival junto al peón y tu rey lejos: tablas.',
    },
  },
  {
    id: 'queen-vs-rook',
    level: 5,
    title: 'Dama contra torre',
    fens: ['8/8/8/8/1k6/8/2r5/Q3K3 w - - 0 1'],
    goal: 'capture',
    hint: 'Busca horquillas y jaques para ganar la torre o cortar al rey.',
    theory: {
      idea: 'La dama gana a la torre, pero es una técnica larga. Se usan jaques y horquillas para ganar la torre o llevar al rey rival a una posición donde no pueda defenderla.',
      plan: [
        'Mantén tu rey cerca de la dama para evitar jaques y clavadas.',
        'Da jaques que lleven al rey rival lejos de su torre.',
        'Busca la horquilla (jaque y ataque a la torre) para capturarla.',
      ],
      mistakes: [
        'Alejar a la dama de tu rey: la torre da jaques con clavadas.',
        'Dar jaques inútiles que permiten al rival acercar el rey a su torre.',
      ],
      rule: 'Dama contra torre: jaques y horquillas hasta ganar la torre.',
    },
  },
  {
    id: 'queen-vs-rook-pawn',
    level: 5,
    title: 'Dama contra torre y peón',
    fens: ['8/8/8/8/1k6/p7/2r5/Q3K3 w - - 0 1'],
    goal: 'capture',
    hint: 'Empieza con jaque para ganar tiempo y no dejes avanzar el peón.',
    theory: {
      idea: 'Con un peón de más el bando de la torre juega a la fortaleza y a coronar. La dama gana si captura la torre con jaques y horquillas antes de que el peón avance más.',
      plan: [
        'Da jaque primero y mantén el control del peón.',
        'Busca la horquilla contra el rey y la torre.',
        'Captura la torre: con dama contra peón y rey, el resto es sencillo.',
      ],
      mistakes: [
        'Dejar que el peón avance sin control.',
        'Dar jaques que no ganan nada y permiten al rival respirar.',
      ],
      rule: 'Dama contra torre y peón: jaques y horquillas antes de que avance el peón.',
    },
  },
  {
    id: 'queen-vs-two-rooks',
    level: 5,
    title: 'Dama contra dos torres',
    fens: ['8/8/8/4k3/8/2rr4/8/Q3K3 w - - 0 1'],
    goal: 'draw',
    holdMoves: 15,
    hint: 'Las torres protegidas entre sí forman una fortaleza: busca desconectarlas.',
    theory: {
      idea: 'Dama contra dos torres suele ser tablas: las torres protegidas entre sí, con su rey cerca, forman una fortaleza. La dama solo gana si logra desconectar las torres con jaques y horquillas.',
      plan: [
        'Busca jaques que separen las torres o las dejen sin protección.',
        'Mantén tu rey a salvo: las torres dan jaques desde lejos.',
        'Si las torres permanecen conectadas, acepta las tablas.',
      ],
      mistakes: [
        'Dejar la dama atacada por las dos torres a la vez.',
        'Perseguir sin plan: las torres se protegen mutuamente.',
      ],
      rule: 'Dama contra dos torres conectadas: tablas, salvo que consigas desconectarlas.',
    },
  },

  // ---------- Level 6: practical endings ----------
  {
    id: 'rook-two-pawns',
    level: 6,
    title: 'Torre y dos peones contra torre',
    fens: ['r5k1/8/8/8/8/5PP1/6K1/R7 w - - 0 1'],
    goal: 'promote',
    hint: 'Con dos peones de ventaja, activa la torre y cambia torres solo si el final de peones gana.',
    theory: {
      idea: 'Con dos peones de ventaja en un mismo flanco, el plan es activar la torre, acercar el rey y cambiar las torres si el final de peones es ganador.',
      plan: [
        'Activa tu torre: no la dejes pasiva en la última fila.',
        'Acerca el rey a los peones y avanza el rey con ellos.',
        'Cambia las torres solo si el final de peones es ganador.',
      ],
      mistakes: [
        'Cambiar torres a ciegas: el final de peones puede ser tablas.',
        'Dejar al rey lejos de los peones.',
      ],
      rule: 'Con ventaja de peones: torre activa, rey cerca de los peones y cambia solo si el final de peones gana.',
    },
  },
  {
    id: 'pawn-race',
    level: 6,
    title: 'Peones en flancos opuestos: la carrera',
    fens: ['6k1/pp6/8/8/8/8/5PPP/6K1 w - - 0 1'],
    goal: 'promote',
    hint: 'Cuenta la carrera: tu rey debe detener a los peones pasados del flanco contrario.',
    theory: {
      idea: 'Con los peones en flancos opuestos, la clave es la carrera: gana quien crea un peón pasado o corona antes. El rey debe acudir al flanco donde están los peones rivales, y los propios peones deben avanzar a la vez.',
      plan: [
        'Cuenta cuántas jugadas necesita cada peón para coronar.',
        'Acerca tu rey al flanco de los peones rivales para frenarlos.',
        'Avanza tus peones creando un peón pasado antes de que el rival corone.',
      ],
      mistakes: [
        'Empujar los peones sin contar la carrera: el rival corona antes.',
        'Dejar al rey lejos de los peones rivales.',
      ],
      rule: 'En una carrera de peones, cuenta jugadas y lleva el rey donde corona el rival.',
    },
  },
  {
    id: 'active-king',
    level: 6,
    title: 'Rey activo con peones bloqueados',
    fens: ['6k1/8/8/p7/P7/8/5K2/8 w - - 0 1'],
    goal: 'draw',
    holdMoves: 12,
    hint: 'Con los peones bloqueados y los reyes activos, ninguno puede entrar sin riesgo.',
    theory: {
      idea: 'En un final de peones el rey es una pieza de ataque. Con los peones bloqueados gana quien invade primero por un flanco; si ambos reyes están activos, el final es de tablas.',
      plan: [
        'Lleva tu rey al centro cuanto antes: es una pieza activa.',
        'Vigila la entrada del rey rival por el flanco opuesto.',
        'Si los dos reyes están activos y los peones bloqueados, acepta las tablas.',
      ],
      mistakes: [
        'Dejar el rey pasivo: el rey rival entra por el flanco.',
        'Perder tiempo con el rey en una esquina.',
      ],
      rule: 'En finales de peones, el rey va al centro: quien llega antes decide.',
    },
  },
];
