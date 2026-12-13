// Textos del perfil de playa (copiados del diccionario "es" de public/js/i18n.js).
// Solo español por ahora.

const ES: Record<string, string> = {
  'perfilPlaya.btnFavorito': 'Añadir a favoritos',
  'perfilPlaya.enFavoritos': 'En favoritos',
  'perfilPlaya.descripcion': 'Descripción',
  'perfilPlaya.cargandoInfo': 'Cargando información...',
  'perfilPlaya.acceso': 'Cómo llegar',
  'perfilPlaya.cercanosComida': 'Lugares para Comer a menos de 10 minutos de',
  'perfilPlaya.cercanosLugares': 'Lugares de interés cerca de',
  'perfilPlaya.playas45': 'Playas a menos de 45 minutos de',
  'perfilPlaya.fichaIdealPara': 'Ideal para',
  'perfilPlaya.fichaTipoAgua': 'Tipo de agua',
  'perfilPlaya.fichaCosto': 'Costo',
  'perfilPlaya.fichaMejorMomento': 'Mejor momento',
  'perfilPlaya.fichaServicios': 'Servicios',
  'perfilPlaya.fichaConsejo': 'Consejo local',
  'perfilPlaya.fichaOjo': 'Ojo',
  'perfilPlaya.fichaVerificadoEl': 'Verificado el {fecha}',
  'perfilPlaya.fichaFuentes': 'Fuentes',
  'playa.noImageTitle': 'Lo sentimos',
  'playa.noImageSubtitle': 'Imagen no disponible',
  'playas.costaPrefix': 'Costa {valor}',
  'playas.costaSur': 'Sur',
  'playas.costaEste': 'Este',
  'playas.costaMetro': 'Metro',
  'playas.costaNorte': 'Norte',
  'playas.costaOeste': 'Oeste',
  'playas.costaIslas': 'Islas Municipio',
  'playas.climaDesconocido': 'Clima desconocido',
  'area.noDisponible': 'No disponible',
  'area.playaSinNombre': 'Playa sin nombre',
  'time.inMinute': 'a {n} minuto',
  'time.inMinutes': 'a {n} minutos',
  'time.inHour': 'a {n} hora',
  'time.inHours': 'a {n} horas',
  'time.inHoursMinutes': 'a {h} h {m} min',

  'estadoPlaya.titulo': 'Así está la playa ahora',
  'estadoPlaya.enVivo': 'En vivo',
  'estadoPlaya.cargando': 'Buscando cómo está la playa…',
  'estadoPlaya.cielo.despejado': 'Despejado',
  'estadoPlaya.cielo.parcial': 'Parcialmente nublado',
  'estadoPlaya.cielo.nublado': 'Nublado',
  'estadoPlaya.cielo.neblina': 'Neblina',
  'estadoPlaya.cielo.llovizna': 'Llovizna',
  'estadoPlaya.cielo.lluvia': 'Lluvia',
  'estadoPlaya.cielo.aguaceros': 'Aguaceros',
  'estadoPlaya.cielo.tormenta': 'Tormenta eléctrica',
  'estadoPlaya.sensacion': 'Se siente como {temp}°F',
  'estadoPlaya.minMax': 'Mín. {min}° · Máx. {max}°',
  'estadoPlaya.aviso.tsunami': 'Aviso de tsunami',
  'estadoPlaya.aviso.huracan': 'Aviso de huracán',
  'estadoPlaya.aviso.tormentaTropical': 'Aviso de tormenta tropical',
  'estadoPlaya.aviso.tormentaSevera': 'Aviso de tormenta severa',
  'estadoPlaya.aviso.corrientes': 'Aviso de corrientes peligrosas',
  'estadoPlaya.aviso.oleajeAlto': 'Aviso de oleaje alto',
  'estadoPlaya.aviso.inundacionCostera': 'Aviso de inundación costera',
  'estadoPlaya.aviso.calor': 'Aviso de calor',
  'estadoPlaya.aviso.inundacionRepentina': 'Aviso de inundaciones repentinas',
  'estadoPlaya.aviso.embarcaciones': 'Aviso para embarcaciones pequeñas',
  'estadoPlaya.aviso.inundacion': 'Aviso de inundación',
  'estadoPlaya.aguaNoApta.titulo': 'Agua no apta para bañistas',
  'estadoPlaya.aguaNoApta.detalle':
    'El DRNA encontró bacterias por encima del límite en el último muestreo. Mejor no meterse al agua.',
  'estadoPlaya.avisoFuente': 'Servicio Nacional de Meteorología.',
  'estadoPlaya.avisoFuenteHasta': 'Servicio Nacional de Meteorología · Vigente hasta el {hasta}.',
  'estadoPlaya.paraQue': '¿Para qué está buena ahora?',
  'estadoPlaya.act.nadar': 'Nadar',
  'estadoPlaya.act.surfear': 'Surfear',
  'estadoPlaya.act.snorkel': 'Snorkel',
  'estadoPlaya.act.kayak': 'Kayak',
  'estadoPlaya.act.paddle': 'Paddle',
  'estadoPlaya.est.buena': 'Buena',
  'estadoPlaya.est.precaucion': 'Con precaución',
  'estadoPlaya.est.no': 'No recomendable',
  'estadoPlaya.motivo.aguaNoApta': 'No apta para bañarse según el DRNA.',
  'estadoPlaya.motivo.aguaNoAptaRemar': 'Agua no apta para bañarse (DRNA): rema sin meterte al agua.',
  'estadoPlaya.motivo.avisoGrave': 'Hay un aviso oficial grave para la zona.',
  'estadoPlaya.motivo.tormenta': 'Hay tormenta eléctrica: sal del agua y de la arena.',
  'estadoPlaya.motivo.noche': 'Ya es de noche; espera a que salga el sol.',
  'estadoPlaya.motivo.corrientes': 'Hay aviso de corrientes peligrosas en la zona.',
  'estadoPlaya.motivo.sinDatosMar': 'No tenemos datos del mar en este momento.',
  'estadoPlaya.motivo.marFuerte': 'El mar está fuerte.',
  'estadoPlaya.motivo.marMovido': 'El mar está movido; quédate donde des pie.',
  'estadoPlaya.motivo.aguaProtegida': 'Agua protegida y tranquila.',
  'estadoPlaya.motivo.marTranquilo': 'Mar tranquilo.',
  'estadoPlaya.motivo.soloExpertos': 'Olas grandes: solo para surfers con experiencia.',
  'estadoPlaya.motivo.sinOlas': 'Casi no hay olas.',
  'estadoPlaya.motivo.olasPequenas': 'Olas pequeñas o cortas.',
  'estadoPlaya.motivo.buenasOlas': 'Buenas olas para correr.',
  'estadoPlaya.motivo.pocaVisibilidad': 'El agua está muy movida para ver el fondo.',
  'estadoPlaya.motivo.visibilidadRegular': 'La visibilidad puede estar regular.',
  'estadoPlaya.motivo.aguaClara': 'Mar en calma: buen momento para ver el fondo.',
  'estadoPlaya.motivo.marMovidoRemar': 'Muy movido para remar.',
  'estadoPlaya.motivo.vientoRemar': 'Hay viento u oleaje: rema con cuidado.',
  'estadoPlaya.motivo.aguaLlana': 'Agua llana: buena para remar.',
  'estadoPlaya.frase.tormentaAhora': 'Hay tormenta eléctrica en la zona.',
  'estadoPlaya.frase.lluviaAhora': 'Está lloviendo en la zona.',
  'estadoPlaya.frase.tormentaLuego': 'Podría haber tormenta cerca de las {hora}.',
  'estadoPlaya.frase.lluviaLuego': 'Podría llover cerca de las {hora}.',
  'estadoPlaya.frase.sinLluvia': 'No se espera lluvia en las próximas horas.',
  'estadoPlaya.frase.vientoFuerte': 'Hay viento fuerte.',
  'estadoPlaya.frase.calor': 'Hace mucho calor: hidrátate y busca sombra.',
  'estadoPlaya.frase.sol': 'El sol pica fuerte: usa bloqueador.',
  'estadoPlaya.frase.olas': 'Olas de unos {pies} pies mar afuera.',
  'estadoPlaya.frase.olasProtegida':
    'Mar afuera hay olas de unos {pies} pies; en esta playa el agua llega más calmada.',
  'estadoPlaya.frase.olasSuben': 'Van subiendo en las próximas horas.',
  'estadoPlaya.frase.olasBajan': 'Van bajando en las próximas horas.',
  'estadoPlaya.pies': 'pies',
  'estadoPlaya.olas': 'Olas',
  'estadoPlaya.agua': 'Agua',
  'estadoPlaya.viento': 'Viento',
  'estadoPlaya.lluvia': 'Lluvia hoy',
  'estadoPlaya.uv': 'UV máx.',
  'estadoPlaya.puestaSol': 'Puesta de sol',
  'estadoPlaya.salidaSol': 'Salida del sol',
  'estadoPlaya.fuentes': 'Fuentes',
  'estadoPlaya.fuenteNws': 'Servicio Nacional de Meteorología',
  'estadoPlaya.aclaracion':
    'Son datos de la zona y pueden cambiar rápido; no garantizan que sea seguro meterse al agua. Sigue las banderas y al salvavidas.',
  'estadoPlaya.reportes.titulo': 'Lo que reporta la gente (últimas {horas} h)',
  'estadoPlaya.reportes.sargazo': 'Reportaron sargazo',
  'estadoPlaya.reportes.aguasVivas': 'Reportaron aguas vivas',
  'estadoPlaya.reportes.uno': '1 reporte · {hace}',
  'estadoPlaya.reportes.varios': '{n} reportes · {hace}',
  'estadoPlaya.reportes.pregunta': '¿Estás en la playa? Avisa a los demás:',
  'estadoPlaya.reportes.btnSargazo': 'Hay sargazo',
  'estadoPlaya.reportes.btnAguasVivas': 'Hay aguas vivas',
  'estadoPlaya.reportes.gracias': '¡Gracias por avisar!',
  'estadoPlaya.reportes.error': 'No se pudo enviar. Intenta otra vez.',
  'estadoPlaya.reportes.nota': 'Son avisos de visitantes, no datos oficiales.',
};

/** Texto en español con {variables}. Como en estadoPlaya.js, quita el doble punto que deja "p. m." al final. */
export function tp(key: string, vars?: Record<string, string | number>): string {
  let text = ES[key] ?? key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (_m, name: string) => (vars[name] != null ? String(vars[name]) : `{${name}}`));
  }
  return text.replace(/\.\.(?=\s|$)/g, '.');
}

/** formatTiempo de shared/osrmClient.js: segundos → "a 6 minutos" / "a 1 h 5 min". */
export function formatTiempo(seconds: number | null | undefined): string {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return 'N/D';
  const totalMin = Math.round(s / 60);
  if (totalMin < 60) return tp(totalMin === 1 ? 'time.inMinute' : 'time.inMinutes', { n: totalMin });
  const horas = Math.floor(totalMin / 60);
  const minutos = totalMin % 60;
  const horasTexto = tp(horas === 1 ? 'time.inHour' : 'time.inHours', { n: horas });
  if (minutos === 0) return horasTexto;
  return tp('time.inHoursMinutes', { h: horas, m: minutos });
}

/** tiempoAproxSlide de las tarjetas: "a 6 minutos" → "a 6 min aprox". */
export function tiempoAproxSlide(texto: string | null | undefined): string {
  const t0 = String(texto || '').trim();
  if (!t0 || /^n\/?[ad]$/i.test(t0)) return '';
  const corto = t0
    .replace(/^a\s+/i, '')
    .replace(/\s*minutos?/i, ' min')
    .replace(/\s*horas?/i, ' h')
    .replace(/\s+y\s+/i, ' ')
    .trim();
  return `a ${corto} aprox`;
}

export function traducirCostaEs(costa: string | null | undefined): string {
  const normalized = String(costa || '').trim().toLowerCase();
  const map: Record<string, string> = {
    sur: tp('playas.costaSur'),
    este: tp('playas.costaEste'),
    metro: tp('playas.costaMetro'),
    norte: tp('playas.costaNorte'),
    oeste: tp('playas.costaOeste'),
    'islas municipio': tp('playas.costaIslas'),
    islas: tp('playas.costaIslas'),
  };
  return map[normalized] || String(costa || '');
}
