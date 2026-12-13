// Textos en español del guía "¿En qué te puedo ayudar hoy?" (mismos que public/js/i18n.js, claves pv.*).

export const GUIA_STRINGS = {
  titulo: '¿En qué te puedo ayudar hoy?',
  tituloNombre: (nombre: string) => `${nombre}, ¿en qué te puedo ayudar hoy?`,
  queEncontrar: '¿Qué te gustaría encontrar?',
  preguntale: 'Pregúntale a Findixi…',
  preguntar: 'Preguntar',
  recientes: 'Tus búsquedas recientes',
  anteriores: 'Búsquedas anteriores',
  nueva: 'Terminar conversación',
  intro:
    'Dime qué tienes ganas de hacer y te busco opciones de hoy: playas con el estado del mar, charcos, lugares, eventos y dónde comer.',
  chips: ["Playa tranquila pa' los nenes", 'Algo gratis cerca de mí', '¿Qué hay este fin de semana?', 'Planifica mi día por el Sur'],
  conversacion: 'Conversación',
  escribele: 'Escríbele a Findixi…',
  enviar: 'Enviar',
  comoLlegar: 'Cómo llegar',
  ver: 'Ver',
  verPerfil: 'Ver perfil',
  boletos: 'Boletos',
  gratis: 'Gratis',
  pies: (n: number | string) => `${n} pies`,
  mar: {
    tranquilo: 'Mar tranquilo',
    moderado: 'Olas moderadas',
    picado: 'Mar picado',
    aviso: 'Aviso en el mar',
  } as Record<string, string>,
  idea: {
    almorzar: "¿Y pa' almorzar cerca?",
    masCerca: 'Algo más cerca',
    armaDia: 'Planifica mi día',
    otra: 'Otra opción',
    queMas: '¿Qué más hay cerca?',
    cambiaParada: 'Cambia una parada',
    planManana: "Plan pa' mañana",
    masBarato: 'Algo más económico',
  },
  pensando: 'Pensando…',
  err: {
    r429: 'Dame un minutito y vuelve a preguntarme.',
    conectar: 'No pude conectar ahora. Inténtalo otra vez.',
    timeout: 'Me tardé demasiado buscando. ¿Lo intentamos otra vez?',
    completar: 'No pude completar la búsqueda ahora. Inténtalo otra vez.',
    internet: 'No pude conectar. Revisa tu internet e inténtalo otra vez.',
  },
  st: {
    buscar_playas: 'Mirando cómo está el mar…',
    buscar_lugares: 'Buscando lugares…',
    buscar_eventos: 'Revisando eventos…',
    buscar_comercios: 'Buscando dónde comer…',
    detalle: 'Revisando detalles…',
    clima: 'Mirando el clima…',
    mostrar_tarjetas: 'Preparando opciones…',
    default: 'Buscando…',
  } as Record<string, string>,
  playaNoImageTitle: 'Lo sentimos',
  playaNoImageSubtitle: 'Imagen no disponible',
} as const;

// Ejemplos que se escriben solos en la caja (public/js/ejemplosRotativos.js, EJEMPLOS_FE).
export const EJEMPLOS_FE: readonly string[] = [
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

/** Traduce el estado que manda el servidor (nombre de la herramienta) como hace paVamos.js. */
export function statusText(data: unknown): string {
  const key = String(data ?? '');
  if (Object.prototype.hasOwnProperty.call(GUIA_STRINGS.st, key)) return GUIA_STRINGS.st[key];
  return /^[a-z_]+$/.test(key) ? GUIA_STRINGS.st.default : key;
}
