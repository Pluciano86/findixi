import { getLang } from './i18n.js';
// Ejemplos que se escriben solos en la caja de Findixi (placeholder), para que la persona vea qué puede preguntar.
// Se detiene mientras la persona escribe o tiene la caja seleccionada.
export const EJEMPLOS_FE = [
  '¿Qué playa está tranquila hoy?',
  '¿Dónde como mofongo en Ponce?',
  '¿Qué eventos hay este fin de semana?',
  'Un charco pa’ bañarme cerca de Utuado',
  'Brunch abierto ahora cerca de mí',
  'Planifica mi día por el Sur',
  'Algo gratis pa’ hacer con los nenes',
  '¿Dónde venden churrasco cerca de mí?',
  'Un coffee shop tranquilo pa’ trabajar',
  '¿Qué hay abierto ahora cerca de mí?',
  'Un sitio romántico pa’ cenar en San Juan',
];


// Los mismos ejemplos en los otros idiomas de la app (en español se quedan con su sabor boricua).
const EJEMPLOS_IDIOMAS = {
  "en": [
    "Which beach is calm today?",
    "Where can I get mofongo in Ponce?",
    "What's on this weekend?",
    "A river pool to swim near Utuado",
    "Brunch open now near me",
    "Plan my day in the South",
    "Something free to do with the kids",
    "Where can I get churrasco near me?",
    "A quiet coffee shop to work",
    "What’s open right now near me?",
    "A romantic dinner spot in San Juan"
  ],
  "zh": [
    "今天哪个海滩风平浪静？",
    "在庞塞哪里能吃到 mofongo？",
    "这个周末有什么活动？",
    "乌图阿多附近能游泳的天然泳池",
    "我附近现在营业的早午餐",
    "帮我安排南部一日游",
    "带孩子去的免费活动",
    "我附近哪里有烤牛排？",
    "适合工作的安静咖啡馆",
    "我附近现在有什么开着？",
    "圣胡安浪漫的晚餐地点"
  ],
  "fr": [
    "Quelle plage est calme aujourd'hui ?",
    "Où manger un mofongo à Ponce ?",
    "Quoi de prévu ce week-end ?",
    "Une piscine naturelle près d’Utuado",
    "Un brunch ouvert près de moi",
    "Organise ma journée dans le Sud",
    "Une sortie gratuite avec les enfants",
    "Où manger un churrasco près de moi ?",
    "Un café calme pour travailler",
    "Qu’est-ce qui est ouvert près de moi ?",
    "Un resto romantique à San Juan"
  ],
  "pt": [
    "Qual praia está calma hoje?",
    "Onde comer mofongo em Ponce?",
    "O que tem neste fim de semana?",
    "Uma piscina natural perto de Utuado",
    "Brunch aberto agora perto de mim",
    "Monte meu dia no Sul",
    "Algo grátis para fazer com as crianças",
    "Onde tem churrasco perto de mim?",
    "Um café tranquilo para trabalhar",
    "O que está aberto agora perto de mim?",
    "Um lugar romântico para jantar em San Juan"
  ],
  "de": [
    "Welcher Strand ist heute ruhig?",
    "Wo gibt es Mofongo in Ponce?",
    "Was ist dieses Wochenende los?",
    "Ein Naturbecken zum Baden bei Utuado",
    "Brunch in meiner Nähe, jetzt geöffnet",
    "Plane meinen Tag im Süden",
    "Etwas Kostenloses mit den Kindern",
    "Wo gibt es Churrasco in meiner Nähe?",
    "Ein ruhiges Café zum Arbeiten",
    "Was hat jetzt in meiner Nähe offen?",
    "Ein romantisches Restaurant in San Juan"
  ],
  "it": [
    "Quale spiaggia è tranquilla oggi?",
    "Dove mangio il mofongo a Ponce?",
    "Cosa c’è questo fine settimana?",
    "Una piscina naturale vicino a Utuado",
    "Brunch aperto ora vicino a me",
    "Organizza la mia giornata al Sud",
    "Qualcosa di gratis da fare con i bambini",
    "Dove trovo il churrasco vicino a me?",
    "Un caffè tranquillo per lavorare",
    "Cosa è aperto ora vicino a me?",
    "Un posto romantico per cenare a San Juan"
  ],
  "ko": [
    "오늘 잔잔한 해변은 어디예요?",
    "폰세에서 모퐁고 먹을 곳은?",
    "이번 주말에 뭐가 있어요?",
    "우투아도 근처 수영할 천연 수영장",
    "지금 문 연 근처 브런치",
    "남부 하루 일정 짜 줘",
    "아이들과 할 무료 활동",
    "근처 추라스코 맛집은?",
    "일하기 좋은 조용한 카페",
    "지금 근처에 문 연 곳은?",
    "산후안 로맨틱한 저녁 장소"
  ],
  "ja": [
    "今日穏やかなビーチは？",
    "ポンセでモフォンゴを食べるなら？",
    "今週末は何がある？",
    "ウトゥアド近くで泳げる天然プール",
    "近くで今開いているブランチ",
    "南部で一日のプランを作って",
    "子どもと無料で楽しめること",
    "近くでチュラスコが食べられる店は？",
    "仕事に向いた静かなカフェ",
    "近くで今開いているお店は？",
    "サンフアンのロマンチックなディナー"
  ]
};

export function ejemplosFE(lang = getLang()) {
  return EJEMPLOS_IDIOMAS[lang] || EJEMPLOS_FE;
}

export function rotarEjemplos(input, ejemplos = ejemplosFE(), { prefijo = '' } = {}) {
  if (!input || !ejemplos.length) return;
  const lista = [...ejemplos].sort(() => Math.random() - 0.5);
  const original = input.placeholder;
  const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let i = 0, timer = null, activo = false;
  const pausado = () => document.activeElement === input || input.value.trim() !== '';
  const esperar = (ms, fn) => { timer = setTimeout(fn, ms); };

  function siguiente() {
    if (pausado()) { activo = false; input.placeholder = original; return; }
    const texto = lista[i++ % lista.length];
    if (reducido) { input.placeholder = prefijo + texto; return esperar(3500, siguiente); }
    let n = 0;
    const escribir = () => {
      if (pausado()) { activo = false; input.placeholder = original; return; }
      input.placeholder = prefijo + texto.slice(0, ++n);
      if (n < texto.length) esperar(45 + Math.random() * 40, escribir);
      else esperar(2200, borrar);
    };
    const borrar = () => {
      if (pausado()) { activo = false; input.placeholder = original; return; }
      input.placeholder = prefijo + texto.slice(0, --n);
      if (n > 0) esperar(22, borrar);
      else esperar(350, siguiente);
    };
    escribir();
  }
  const arrancar = () => { if (activo || pausado()) return; activo = true; clearTimeout(timer); siguiente(); };
  input.addEventListener('focus', () => { clearTimeout(timer); activo = false; input.placeholder = original; });
  input.addEventListener('blur', () => setTimeout(arrancar, 600));
  input.addEventListener('input', () => { if (!input.value) setTimeout(arrancar, 1500); });
  arrancar();
}
