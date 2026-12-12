/* ===========================================================
   PANEL DE CONTROL DEL PROYECTO  —  cumple-lobby
   Cambia aquí textos, nombres, colores y ajustes.
   Guarda el archivo y recarga index.html con F5.
   =========================================================== */
const CONFIG = {
  nombre: "Fran",
  edad: 21,
  tuNombre: "Yo",               // tu nombre o apodo (aparece en carteles)
  subtitulo: "Hoy cumples 21. Te armé un lobby con todo lo que jugamos juntos. Explóralo.",
  // el mensaje que aparece al abrir el regalo (\n = salto de línea)
  mensajeFinal:
    "Felicidades por un año más siendo malísimo en todos los juegos que tocas. " +
    "En Albion te gankean, en League 'la última' nunca es la última, y en Blox Fruits " +
    "lo único que te salva es la suerte que tienes con las frutas. Igual nadie se queja, " +
    "porque sin ti esas noches serían bien aburridas.\n\n" +
    "Hoy pásala bien con tu familia, que te lo mereces, y que te siga yendo bien en todo lo que hagas. " +
    "Eso sí, ya empieza a chambear de una vez, que a los 21 ya estás viejo.\n\n" +
    "Gracias por estar siempre en la llamada. Feliz cumpleaños, y a por muchas partidas más.",

  /* ---- Los dos en el banco ---- */
  personajes: {
    yo:   { altura: 1.82, piel: 0xc98f62, polo: 0x1d1d22, pantalon: 0x6f8fb5, zapatillas: 0xf2f2f2 },
    fran: { altura: 1.65, piel: 0xc98f62, polo: 0xb9a48a, pantalon: 0x2a2a30, zapatillas: 0xf2f2f2 }
  },

  /* ---- Zona Albion ---- */
  albion: {
    herrero: ["¿Otra vez vienes a reparar? ¿Qué te pasó ahora... gankeado en zona negra?",
              "El set T8 te dura lo que dura una salida con el grupo."],
    mercader: ["Compro barato, vendo caro. Así se hace la plata en Albion.",
               "Tu silver se fue en reparaciones. Lo sé, lo vi todo."],
    gankeado: ["'Es zona segura', dijeron... era zona negra.",
               "Salí con todo el kit. Volví con un palo.",
               "El ganker ni habló. Solo dos dagas y un aviso de muerte."],
    recolector: ["Tres horas picando mineral para que un ganker se lo lleve en 5 segundos.",
                 "Recolectar es relajante... hasta que ves una capucha negra en el mapa."],
    buey: ["El buey carga todo tu botín. Y también se lo llevan cuando te gankean.",
           "Muuu. (Traducción: 'no me lleves a zona negra otra vez')."]
  },

  /* ---- Zona League ---- */
  league: {
    jungla: "LA JUNGLA",          // nombre sobre el venado
    guerreros: ["Aparece justo a tiempo, aplasta y se lleva el dragón. Jungla de toda la vida.",
                "'¿Y el gank a bot?' 'Estaba haciendo dragón.' Siempre está haciendo dragón.",
                "Aplastar por 1200. El jungla enemigo ni lo vio venir."],
    minion: ["La torreta solo dispara a los que se acercan. Como tú cuando te piden ir a top.",
             "Los súbditos caminan, mueren y vuelven. Igual que nosotros con 'la última partida'."],
    arbusto: ["Hay alguien escondido mirándote... y un ward. Alguien sabía que vendrías aquí."],
    nexo: ["El Nexo. Si cae, 'la última partida' por fin termina.",
           "Brilla bonito. Lástima que siempre lo rompen a los 40 minutos."]
  },

  /* ---- Zona Blox Fruits ---- */
  blox: {
    cartel: "2 semanas rusheando sin parar",
    peleaYo: "Portal",           // tu fruta
    peleaFran: "Yeti",           // fruta de Fran
    pelea: ["PvP: Yeti vs Portal. Portal necesita skill de verdad... la Yeti solo necesita suerte.",
            "Revancha pendiente. Siempre hay revancha pendiente."],
    meli: ["Meli: 'Soy muy bueno con Buda.'", "Meli: 'Con Ghoul V4 nadie me gana.' (Nadie le cree.)"],
    dragon: ["La fruta Dragón: 25 dólares bien invertidos... o eso dicen.",
             "Precio: 25 dólares. Lo que dura en PvP: ya veremos."],
    suerte: ["La suerte de Fran: tira un roll y le sale una mítica. Nosotros: 47 Bananas.",
             "Ciencia: nadie sabe cómo Fran consigue tantas frutas."]
  },

  /* ---- Zona Genshin (cuarentena) ---- */
  genshin: {
    orbe: ["Pediste un deseo... ★3: Palo de madera. Gracias por jugar.",
           "Probabilidad de que sea bueno: 0.6%. Pero igual la gastaste.",
           "80 deseos. Resultado: 80 palos. Récord personal."],
    aburrido: ["...", "Llevo 3 horas haciendo dailies. Ayuda.", "Ya casi tengo la resina... para mañana."],
    cartel: ["ZONA DE CUARENTENA. Juego malísimo (opinión oficial del lobby)."],
    mision: ["Misión: recoge 10.000 palos. Recompensa: 1 palo.",
             "Misión: habla con 47 personas para entregar una carta. La carta dice 'hola'.",
             "Misión diaria: sufre un poco. Recompensa: 20 primogemas (no alcanzan)."],
    planeador: ["Un planeador. La única salida de esta zona.", "Si lo usas desde el puente, quizás llegues a Albion."],
    // frases que Pimpón dice sola (globo de chat)
    pimpon: ["¡Pimpón NO es comida de emergencia!", "¿Otro palo? Pimpón está decepcionada.",
             "Pimpón tiene hambre... ¿hay pollo?", "¡Vamos a hacer las dailies! ...otra vez."],
    // lo que responde si le hablas
    pimponHabla: ["Pimpón dice: vuelve al lobby, aquí siempre llueve.",
                  "Pimpón se comió tu resina. Perdón. (No lo siente.)",
                  "Pimpón tiró 80 deseos y le salió un palo. Como a todos."]
  },

  /* ---- Isla "El Comienzo" (ARK) ---- */
  ark: {
    tribu: ["¡Feliz cumple, fran1212! La tribu NAMELESS completa vino a celebrar.",
            "4XM lleva la corona, pero hoy el rey eres tú.",
            "Ocho personas, cero titanes. Pero hay torta."],
    meli: ["Me cagearon un ratito nomás... ¿alguien tiene la llave?",
           "La tribu enemiga me secuestró justo antes de la raid. Mala suerte, ¿no?",
           "Sigo aquí. Feliz cumple igual, Fran."],
    titanes: ["Tres torres de cristal: roja, verde y azul. Ahí guardó la otra tribu los titanes que tanto nos costó domesticar.",
              "Nos preparamos semanas para la raid... y se quedaron con Meli. Raid cancelada."],
    trex: ["Se llama T-rex. Muy original, lo sabemos.", "Montura de hierro, dientes de sobra. El mejor tame de la tribu."],
    dinos: ["Tame de la tribu NAMELESS. Lo cuidamos más que a Meli.", "Costó días domesticarlo. Valió la pena."],
    dodo: ["El dodo es el verdadero jefe de la tribu.", "Este dodo ha sobrevivido más que todos nosotros juntos."],
    base: ["La base de la tribu NAMELESS. Paja, troncos y mucha fe.", "Aquí nadie duerme de noche: siempre hay alguien raideando."],
    caja: ["La caja de suministros traía... una bengala y dos bayas. Clásico."]
  },

  /* ---- Interactivos ---- */
  cartas: [
    "Carta 1: ¿Te acuerdas de la primera vez que nos gankearon en Albion? Yo sí. Todavía duele.",
    "Carta 2: 2 semanas rusheando Blox Fruits. Ni para los exámenes estudiamos así.",
    "Carta 3: Meli sigue diciendo que es bueno con Buda. Alguien dígale.",
    "Carta 4: 'La última de League'. Mentira número 1 de nuestra amistad.",
    "Carta 5: Gracias por estar siempre en la llamada. Feliz cumple, Fran."
  ],
  danio: ["9.999.999", "¡CRÍTICO!", "MISS", "-1 (estilo Genshin)", "GANKED!", "PENTAKILL", "x47 Bananas"],
  pesca: [
    "Pescaste: una bota vieja. Clásico.",
    "Pescaste: una fruta Banana. Otra más para la colección.",
    "Pescaste: la tarjeta de 25 dólares de la Dragón (vacía).",
    "Pescaste: un pez con cara de jugador de Genshin. Lo devolviste al agua.",
    "Pescaste: el silver que perdiste en Albion. Ah no, era una piedra.",
    "Pescaste: ¡un pez legendario! Se escapó porque Fran no estaba para darle suerte."
  ],
  cofres: [
    "Cofre 1/5: encontraste 1 Silver. Albion te mira y se ríe.",
    "Cofre 2/5: un ward de League. Ahora ves todo.",
    "Cofre 3/5: una fruta misteriosa... era Banana.",
    "Cofre 4/5: un deseo de Genshin sin usar. Lo tiraste al río.",
    "Cofre 5/5: ¡todos los cofres! Eres oficialmente más suertudo que Fran (mentira)."
  ]
};

const SETTINGS = {
  velocidad: 5,             // caminar
  velocidadCorrer: 8.5,     // con Shift
  sensibilidad: 0.0022,     // mouse
  fov: 72,                  // campo de visión
  sombras: true,            // apaga si va lento
  calidad: 1.5,             // resolución máx. (1 = más rápido)
  volumenMusica: 0.35,
  volumenAmbiente: 0.4
};
