const LINES = {
  en: {
    system: 'You are a poetic thinker. Write one short, original motivational quote (1-2 sentences). Do not attribute it to anyone. No preamble, no quotation marks \u2014 just the quote itself.',
    ask: 'Write one original motivational line of at most 22 words. Build it on this image: {anchor}. Let it quietly be about {theme} without using the word "{theme}" or its forms. Do not use the shape "X is not Y, but Z". Do not begin with "True". No famous sayings, no attribution, no quotation marks. Only the line.',
    reject: [/^\W*true\b/i, /\bis not\b[\s\S]*\b(but|it's)\b/i, /absence of fear|great work is to love|thousand miles/i],
    themes: ['patience', 'courage', 'starting over', 'small steps', 'failure', 'curiosity', 'rest', 'discipline', 'kindness', 'change', 'focus', 'learning', 'hope', 'gratitude', 'friendship', 'fear', 'growth', 'time', 'creativity', 'resilience', 'honesty', 'balance', 'ambition', 'letting go'],
    anchors: ['a kettle coming to the boil', 'a key that no longer fits its lock', 'frost on a window', 'a paper boat in a gutter',
      'moss on the north side of a tree', "a lighthouse keeper's log", 'a borrowed ladder', 'a seed packet in a drawer',
      'a bicycle with one flat tyre', 'a bridge half built', 'a candle in a power cut', 'bread rising under a cloth',
      'a compass in a coat pocket', 'a garden after rain', 'a map with folds worn white', 'a violin left out of its case',
      'a tide coming in', 'a kite caught in a tree', 'footprints in fresh snow', 'a jar of buttons', 'an unfinished letter',
      'a train platform at dawn', 'a sourdough starter', 'a sprained ankle healing', 'a river stone worn smooth',
      'a cracked teacup mended with gold', 'a night bus', 'a pencil worn to a stub', 'a beehive in winter',
      'a sailboat waiting for wind', 'a chess pawn reaching the last row', 'a lantern on a hill path', 'a dog-eared library book',
      'roots splitting a pavement', 'a clock with a missing hand', 'a fishing line in still water', 'a scarf being knitted',
      'a staircase in the dark', 'a puddle reflecting the sky', 'a door left ajar', 'a mountain hut with one bed',
      'a recipe card stained with flour', 'a bird testing a branch', 'a quiet street after a parade', 'a pair of muddy boots',
      'an orchard in blossom', 'a rowing boat with one oar', 'a first draft full of crossings-out', 'a well with a long rope',
      'a sunflower turning', 'a tent pitched in wind', 'a radio finding a station', 'a glass of water on a bedside table',
      'a swing still moving', 'a mapmaker at a coastline', 'a snail crossing a path', 'a pottery wheel spinning',
      'a ship in a bottle', 'a field after the harvest', 'a balcony full of herbs'],
    ready: ['Begin before you feel ready; readiness is something you pick up on the way.',
      'The bridge gets built from the side you are standing on.',
      'Rest is part of the work, the way silence is part of a song.',
      'Keep the first draft. It shows how far the last one travelled.',
      'Roots grow in the months when nothing seems to happen.',
      'Ask the simple question; half the room is waiting for it.',
      'Courage can be as plain as sending the message you have rewritten four times.',
      'Mend it with gold or with string, but mend it and use it.',
      'The tide goes out too, and the sea is still the sea.',
      'What you practise in small rooms, you carry into large ones.',
      'Leave a little light on for the person you are becoming.',
      'An honest no makes room for a better yes.',
      'Maps go out of date; curiosity keeps its bearings.',
      'Bread rises without applause.',
      'Be as patient with yourself as you are with the garden.',
      'Finish one thing today, however small, and let it pull the next one along.']
  },
  es: {
    system: 'Escribes frases motivadoras breves en español. Tu español es claro, correcto y natural.',
    ask: '{examples}\n\nEscribe una frase motivadora nueva en español, breve y natural, como las de arriba, de 20 palabras como máximo. Parte de esta imagen: {anchor}. El tema es {theme}. Responde solo con la frase.',
    calm: true,
    reject: [/^\W*la verdadera?\b/i, /\bno es\b[\s\S]*\bsino\b/i, /ausencia de miedo|mil millas|mil leguas/i],
    themes: ['la paciencia', 'el valor', 'volver a empezar', 'los pequeños pasos', 'el fracaso', 'la curiosidad', 'el descanso', 'la constancia', 'la amabilidad', 'el cambio', 'la concentración', 'aprender', 'la esperanza', 'la gratitud', 'la amistad', 'el miedo', 'crecer', 'el tiempo', 'la creatividad', 'la fortaleza', 'la honestidad', 'el equilibrio', 'la ambición', 'soltar'],
    anchors: ['una tetera a punto de hervir', 'una llave que ya no abre su cerradura', 'escarcha en una ventana', 'un barco de papel en un charco', 'musgo en la cara norte de un árbol', 'una escalera prestada', 'un sobre de semillas en un cajón', 'una bicicleta con una rueda pinchada', 'un puente a medio construir', 'una vela durante un apagón', 'el pan subiendo bajo un paño', 'una brújula en el bolsillo de un abrigo', 'un jardín después de la lluvia', 'un mapa gastado por los pliegues', 'la marea que sube', 'una cometa atrapada en un árbol', 'huellas en la nieve reciente', 'una carta sin terminar', 'un andén de tren al amanecer', 'una piedra de río alisada por el agua', 'una taza rota pegada con oro', 'un lápiz casi gastado', 'un velero que espera el viento', 'un farol en un camino de montaña', 'un libro de biblioteca con las esquinas dobladas', 'unas raíces que levantan la acera', 'una bufanda a medio tejer', 'una puerta entreabierta', 'un par de botas con barro', 'un huerto en flor', 'un girasol que gira', 'un balcón lleno de hierbas'],
    ready: ['Empieza antes de sentirte listo; la confianza se recoge por el camino.',
      'El puente se construye desde la orilla en la que estás.',
      'El descanso forma parte del trabajo, como el silencio forma parte de la canción.',
      'Guarda el primer borrador: enseña todo lo que ha viajado el último.',
      'Las raíces crecen en los meses en que parece que no pasa nada.',
      'Haz la pregunta sencilla; media sala la está esperando.',
      'A veces el valor es enviar por fin el mensaje que has reescrito cuatro veces.',
      'Arréglalo con oro o con cuerda, pero arréglalo y úsalo.',
      'La marea también se retira, y el mar sigue siendo el mar.',
      'Lo que ensayas en cuartos pequeños te acompaña a los grandes.',
      'Deja una luz encendida para la persona en la que te estás convirtiendo.',
      'Un no sincero deja sitio para un sí mejor.',
      'Los mapas envejecen; la curiosidad no pierde el norte.',
      'El pan sube sin aplausos.',
      'Ten contigo la paciencia que tienes con el jardín.',
      'Termina hoy una cosa, por pequeña que sea, y deja que tire de la siguiente.']
  },
  fr: {
    system: 'Tu écris de courtes phrases motivantes en français. Ton français est clair, correct et naturel.',
    ask: '{examples}\n\nÉcris une nouvelle phrase motivante en français, courte et naturelle, comme celles du dessus, de 20 mots au maximum. Pars de cette image : {anchor}. Le thème est {theme}. Réponds seulement par la phrase.',
    calm: true,
    reject: [/^\W*(le|la) (vrai|véritable)\b/i, /n[’']est pas[\s\S]*\bmais\b/i, /absence de peur|mille lieues/i],
    themes: ['la patience', 'le courage', 'recommencer', 'les petits pas', 'l’échec', 'la curiosité', 'le repos', 'la rigueur', 'la gentillesse', 'le changement', 'la concentration', 'apprendre', 'l’espoir', 'la gratitude', 'l’amitié', 'la peur', 'grandir', 'le temps', 'la créativité', 'la résilience', 'l’honnêteté', 'l’équilibre', 'l’ambition', 'lâcher prise'],
    anchors: ['une bouilloire qui commence à chanter', 'une clé qui n’ouvre plus sa serrure', 'du givre sur une vitre', 'un bateau en papier dans un caniveau', 'de la mousse sur le côté nord d’un arbre', 'une échelle empruntée', 'un sachet de graines dans un tiroir', 'un vélo à la roue crevée', 'un pont à moitié construit', 'une bougie pendant une panne de courant', 'du pain qui lève sous un torchon', 'une boussole dans une poche de manteau', 'un jardin après la pluie', 'une carte usée par les plis', 'la marée qui monte', 'un cerf-volant pris dans un arbre', 'des pas dans la neige fraîche', 'une lettre inachevée', 'un quai de gare à l’aube', 'un galet poli par la rivière', 'une tasse fêlée réparée à l’or', 'un crayon presque fini', 'un voilier qui attend le vent', 'une lanterne sur un chemin de colline', 'un livre de bibliothèque aux pages cornées', 'des racines qui soulèvent un trottoir', 'une écharpe à moitié tricotée', 'une porte entrouverte', 'une paire de bottes boueuses', 'un verger en fleurs', 'un tournesol qui se tourne', 'un balcon plein d’herbes'],
    ready: ['Commencez avant de vous sentir prêt ; l’assurance se ramasse en chemin.',
      'Le pont se construit depuis la rive où vous êtes.',
      'Le repos fait partie du travail, comme le silence fait partie de la chanson.',
      'Gardez le premier brouillon : il montre tout le chemin du dernier.',
      'Les racines poussent pendant les mois où rien ne semble se passer.',
      'Posez la question simple ; la moitié de la salle l’attend.',
      'Le courage, c’est parfois envoyer enfin le message réécrit quatre fois.',
      'Réparez-le avec de l’or ou de la ficelle, mais réparez-le et servez-vous-en.',
      'La marée se retire aussi, et la mer reste la mer.',
      'Ce que vous travaillez dans une petite pièce vous suit dans les grandes.',
      'Laissez une lumière allumée pour la personne que vous devenez.',
      'Un non sincère fait de la place pour un meilleur oui.',
      'Les cartes vieillissent ; la curiosité garde le cap.',
      'Le pain lève sans applaudissements.',
      'Soyez aussi patient avec vous-même qu’avec le jardin.',
      'Finissez une chose aujourd’hui, même petite, et laissez-la entraîner la suivante.']
  },
  ja: {
    system: 'あなたは短い励ましの言葉を日本語で書きます。わかりやすく、自然で正しい日本語を使います。',
    ask: '{examples}\n\n上のような、短くて自然な日本語の励ましの言葉を新しく一つ書いてください。{anchor}を思い浮かべて、{theme}について書きます。言葉だけを答えてください。',
    calm: true,
    reject: [/ではなく|じゃなく/, /千里の道/],
    themes: ['忍耐', '勇気', 'やり直し', '小さな一歩', '失敗', '好奇心', '休息', '習慣', '優しさ', '変化', '集中', '学び', '希望', '感謝', '友情', '恐れ', '成長', '時間', '創造', '立ち直る力', '正直さ', 'バランス', '目標', '手放すこと'],
    anchors: ['お湯が沸きはじめたやかん', 'もう合わなくなった鍵', '窓に降りた霜', '水たまりに浮かぶ紙の舟', '木の北側に生えた苔', '借りてきたはしご', '引き出しの中の種の袋', 'パンクした自転車', '造りかけの橋', '停電の夜のろうそく', '布の下でふくらむパン生地', 'コートのポケットの方位磁針', '雨上がりの庭', '折り目のすり切れた地図', '満ちてくる潮', '木に引っかかった凧', '新雪についた足あと', '書きかけの手紙', '夜明けの駅のホーム', '川で丸くなった石', '金で継いだ茶碗', '短くなった鉛筆', '風を待つ帆船', '山道の灯り', '角の折れた図書館の本', '舗道を持ち上げる木の根', '編みかけのマフラー', '少し開いたドア', '泥のついた長靴', '花の咲いた果樹園', '太陽を追うひまわり', 'ハーブでいっぱいのベランダ'],
    ready: ['準備ができる前に始めよう。自信は歩きながら拾っていける。',
      '橋は、いま立っている岸から架けていく。',
      '静けさが歌の一部であるように、休むことも仕事の一部。',
      '最初の下書きは取っておこう。どれだけ遠くまで来たかを教えてくれる。',
      '何も起きていないように見える月に、根は伸びている。',
      '簡単な質問をしてみよう。みんなもそれを待っている。',
      '四回書き直したメッセージを送ること。それも立派な勇気。',
      '金でも糸でもいい。直して、また使おう。',
      '潮が引いても、海は海のまま。',
      '小さな部屋で練習したことは、大きな部屋でも支えになる。',
      'これからの自分のために、小さな灯りをつけておこう。',
      '正直な「いいえ」が、もっといい「はい」の場所をつくる。',
      '地図は古くなっても、好奇心は方角を忘れない。',
      'パンは拍手がなくてもふくらむ。',
      '庭を待つように、自分のことも待ってあげよう。',
      '今日は一つだけ終わらせよう。小さくても、次の一つを連れてくる。']
  },
  'pt-BR': {
    system: 'Você escreve frases motivacionais curtas em português do Brasil. Seu português é claro, correto e natural.',
    ask: '{examples}\n\nEscreva uma frase motivacional nova em português do Brasil, curta e natural, como as de cima, com no máximo 20 palavras. Parta desta imagem: {anchor}. O tema é {theme}. Responda só com a frase.',
    calm: true,
    reject: [/^\W*(a|o) verdadeir[ao]\b/i, /\bnão é\b[\s\S]*\bmas\b/i, /ausência de medo|mil milhas|mil léguas/i],
    themes: ['paciência', 'coragem', 'recomeçar', 'pequenos passos', 'fracasso', 'curiosidade', 'descanso', 'disciplina', 'gentileza', 'mudança', 'foco', 'aprendizado', 'esperança', 'gratidão', 'amizade', 'medo', 'crescimento', 'tempo', 'criatividade', 'resiliência', 'honestidade', 'equilíbrio', 'ambição', 'desapego'],
    anchors: ['uma chaleira começando a ferver', 'uma chave que não abre mais a fechadura', 'geada na janela', 'um barco de papel na enxurrada', 'musgo no lado norte de uma árvore', 'uma escada emprestada', 'um pacote de sementes na gaveta', 'uma bicicleta com o pneu furado', 'uma ponte pela metade', 'uma vela durante um apagão', 'pão crescendo debaixo de um pano', 'uma bússola no bolso do casaco', 'um jardim depois da chuva', 'um mapa gasto nas dobras', 'a maré subindo', 'uma pipa presa na árvore', 'pegadas na areia molhada', 'uma carta inacabada', 'uma plataforma de trem ao amanhecer', 'uma pedra de rio lisa pela água', 'uma xícara trincada colada com ouro', 'um lápis já curtinho', 'um veleiro à espera do vento', 'uma lanterna numa trilha', 'um livro de biblioteca com as pontas dobradas', 'raízes levantando a calçada', 'um cachecol pela metade', 'uma porta entreaberta', 'um par de botas enlameadas', 'um pomar em flor', 'um girassol se virando', 'uma varanda cheia de temperos'],
    ready: ['Comece antes de se sentir pronto; a confiança se junta pelo caminho.',
      'A ponte se constrói a partir da margem em que você está.',
      'O descanso faz parte do trabalho, como o silêncio faz parte da música.',
      'Guarde o primeiro rascunho: ele mostra o quanto o último viajou.',
      'As raízes crescem nos meses em que parece que nada acontece.',
      'Faça a pergunta simples; metade da sala está esperando por ela.',
      'Às vezes, coragem é enviar enfim a mensagem que você reescreveu quatro vezes.',
      'Conserte com ouro ou com barbante, mas conserte e use.',
      'A maré também recua, e o mar continua sendo o mar.',
      'O que você treina em salas pequenas vai com você para as grandes.',
      'Deixe uma luz acesa para a pessoa que você está se tornando.',
      'Um não sincero abre espaço para um sim melhor.',
      'Os mapas envelhecem; a curiosidade não perde o rumo.',
      'O pão cresce sem aplausos.',
      'Tenha com você a paciência que tem com o jardim.',
      'Termine uma coisa hoje, por menor que seja, e deixe que ela puxe a próxima.']
  }
};

const COMMON = {
  en: /\b(the|and|of|is|are|you|your|with|when|that|it|its|to|in)\b/gi,
  es: /(?<!\p{L})(el|la|los|las|y|de|del|que|en|un|una|con|tu|se|es|cuando|para)(?!\p{L})/giu,
  fr: /(?<!\p{L})(le|la|les|et|de|des|du|que|en|un|une|avec|ton|ta|se|est|quand|pour|dans|votre)(?!\p{L})/giu,
  'pt-BR': /(?<!\p{L})(o|a|os|as|e|de|do|da|que|em|um|uma|com|seu|sua|se|é|quando|para|no|na)(?!\p{L})/giu
};

export function quoteLang(code) {
  const want = String(code || 'en').toLowerCase();
  return Object.keys(LINES).find((k) => k.toLowerCase() === want) || Object.keys(LINES).find((k) => k.slice(0, 2) === want.slice(0, 2)) || 'en';
}

export function readyQuotes(code) {
  return LINES[quoteLang(code)].ready;
}

export function quoteMessages(code, { avoidTheme = -1, random = Math.random } = {}) {
  const l = LINES[quoteLang(code)];
  let theme = Math.floor(random() * l.themes.length);
  if (theme === avoidTheme) theme = (theme + 1) % l.themes.length;
  const anchor = l.anchors[Math.floor(random() * l.anchors.length)];
  const from = Math.floor(random() * l.ready.length);
  const examples = [0, 5, 10].map((step) => '- ' + l.ready[(from + step) % l.ready.length]).join('\n');
  return {
    theme,
    sampling: l.calm ? { temperature: 0.7, topP: 0.8, topK: 20 } : { temperature: 0.9, topP: 0.95, topK: 50 },
    messages: [
      { role: 'system', content: l.system },
      { role: 'user', content: l.ask.split('{examples}').join(examples).split('{anchor}').join(anchor).split('{theme}').join(l.themes[theme]) }
    ]
  };
}

export function inLanguage(text, code) {
  const lang = quoteLang(code);
  const s = String(text || '');
  if (lang === 'ja') return /[\u3040-\u30ff]/.test(s);
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(s)) return false;
  const hits = (k) => (s.match(COMMON[k]) || []).length;
  return hits(lang) >= hits('en') && (lang === 'en' || hits(lang) > 0);
}

export function tidyQuote(text, code) {
  const s = String(text || '').replace(/^[\s"'\u201C\u201D\u2018\u2019\u00AB\u300C\u300E-]+/, '').replace(/[\s"'\u201C\u201D\u2018\u2019\u00BB\u300D\u300F]+$/, '');
  return s.replace(/\s*\n+\s*/g, quoteLang(code) === 'ja' ? '' : ' ');
}

const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function usableQuote(text, code) {
  const s = tidyQuote(text, code);
  const ja = quoteLang(code) === 'ja';
  const enough = ja ? s.length >= 9 : s.split(/\s+/).length >= 4;
  return enough && s.length <= (ja ? 70 : 170) && inLanguage(s, code);
}

export function goodQuote(text, code) {
  const s = tidyQuote(text, code);
  const l = LINES[quoteLang(code)];
  return usableQuote(s, code) && !l.ready.some((r) => bare(r) === bare(s)) && !l.reject.some((re) => re.test(s));
}
