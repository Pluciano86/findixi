// Lógica portada de public/js/perfilLugar.js, horariosLugar.js, galeriaLugar.js y lugares.js.
import type { HorarioLugarRow, LugarDetail, LugarListadoItem } from './types';

export const SUPABASE_PUBLIC_BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public';
export const PLACEHOLDER_LUGAR = `${SUPABASE_PUBLIC_BASE}/findixi/imgagenLugarNoDisponible.jpg`;
export const GOOGLE_MAPS_ICON = `${SUPABASE_PUBLIC_BASE}/galeriacomercios/google%20map.jpg`;
export const WAZE_ICON = `${SUPABASE_PUBLIC_BASE}/galeriacomercios/waze.jpg`;

export const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function normalizarTexto(value: unknown = ''): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** formatTiempo de shared/osrmClient.js (español): "a 12 minutos", "a 1 h 5 min". */
export function formatTiempoMinutos(minutos: number | null | undefined): string {
  if (minutos === null || minutos === undefined || !Number.isFinite(minutos) || minutos <= 0) return 'N/D';
  const total = Math.round(minutos);
  if (total < 60) return total === 1 ? 'a 1 minuto' : `a ${total} minutos`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (m === 0) return h === 1 ? 'a 1 hora' : `a ${h} horas`;
  return `a ${h} h ${m} min`;
}

/** buildPublicUrl de galeriaLugar.js */
export function buildLugarImageUrl(rawPath: unknown): string | null {
  const raw = String(rawPath ?? '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const sanitized = raw.replace(/^public\//i, '').replace(/^\/+/, '');
  if (!sanitized) return null;
  if (/^galerialugares\//i.test(sanitized)) {
    return `${SUPABASE_PUBLIC_BASE}/galerialugares/${sanitized.replace(/^galerialugares\//i, '')}`;
  }
  if (/^galeriacomercios\//i.test(sanitized)) {
    return `${SUPABASE_PUBLIC_BASE}/galeriacomercios/${sanitized.replace(/^galeriacomercios\//i, '')}`;
  }
  return `${SUPABASE_PUBLIC_BASE}/galerialugares/${sanitized}`;
}

export function esUrlHttp(value: unknown): boolean {
  return /^https?:\/\/\S+$/i.test(String(value ?? '').trim());
}

export function esLugarTipoMall(lugar: { nombre?: unknown; categoria?: unknown }): boolean {
  const nombre = normalizarTexto(lugar?.nombre);
  const categoria = normalizarTexto(lugar?.categoria);
  if (!nombre && !categoria) return false;
  return (
    /\bmall\b/.test(nombre) ||
    nombre.includes('shopping mall') ||
    categoria.includes('shopping_mall') ||
    categoria.includes('shopping mall')
  );
}

// ---------------------------------------------------------------------------
// Precio (renderAdmisionLugar de perfilLugar.js)
// ---------------------------------------------------------------------------

export type PrecioItem = { monto: number; etiqueta: string };

function esVerdadero(v: unknown): boolean {
  return v === true || v === 'true' || v === 1 || v === '1';
}

/** "$15 general, $12 residentes con ID, $5 niños" → [{monto:15, etiqueta:'General'}, …] */
export function preciosDesdeTexto(texto = ''): PrecioItem[] {
  const limpio = String(texto || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!/\$\s?\d/.test(limpio)) return [];
  const trozos = limpio.split(/[,;]\s*(?=[^,;]*\$\s?\d)/);
  const out: PrecioItem[] = [];
  for (const t of trozos) {
    const m = t.match(/\$\s?(\d+(?:\.\d+)?)/);
    if (!m) continue;
    let etiqueta = t
      .replace(m[0], ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
      .trim();
    etiqueta = etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1);
    out.push({ monto: Number(m[1]), etiqueta });
  }
  return out;
}

export const dinero = (n: number) => `$${Number(n).toFixed(2)}`;

export type AdmisionLugar = {
  grande: string;
  color: string;
  nota: string;
  precios: PrecioItem[];
  sinConfirmar: boolean;
};

export function calcularAdmisionLugar(lugar: Pick<LugarDetail, 'fe_mensaje_admision' | 'precioEntrada' | 'gratis' | 'certeza_admision'>): AdmisionLugar {
  const fuente = String(lugar?.fe_mensaje_admision || lugar?.precioEntrada || '').trim();
  const [principalTxt = '', ...restoTxt] = fuente.split(' · ');
  const esGratis = esVerdadero(lugar?.gratis) || /^gratis/i.test(principalTxt);
  const sinConfirmar =
    /no confirmad|inferid|no identificad/i.test(fuente) || /referencia|inferid/i.test(String(lugar?.certeza_admision || ''));
  const precios = esGratis ? [] : preciosDesdeTexto(principalTxt);

  let grande = 'Por confirmar';
  let color = '#6b7280';
  if (esGratis) {
    grande = 'Gratis';
    color = '#16a34a';
  } else if (precios.length === 1) {
    grande = dinero(precios[0].monto);
    color = '#1f2937';
  } else if (precios.length > 1) {
    grande = `Desde ${dinero(Math.min(...precios.map((p) => p.monto)))}`;
    color = '#1f2937';
  }

  const notas: string[] = [];
  if (precios.length === 1 && precios[0].etiqueta && !/^general$/i.test(precios[0].etiqueta)) notas.push(precios[0].etiqueta);
  if (precios.length > 1) notas.push('Ver precios abajo');
  if (sinConfirmar && grande !== 'Por confirmar') notas.push('Sin confirmar');
  if (!esGratis && !precios.length) notas.push('Confirma antes de ir');
  restoTxt
    .map((x) => x.trim())
    .filter((x) => x && !/^verificad|no confirmad|inferid/i.test(x))
    .forEach((x) => notas.push(x));

  return { grande, color, nota: notas.join(' · '), precios: precios.length > 1 ? precios : [], sinConfirmar };
}

// ---------------------------------------------------------------------------
// Fuente / verificación (renderFuenteLugar de perfilLugar.js)
// ---------------------------------------------------------------------------

export type FuenteLugar = {
  verificacion: string;
  prefijo: string;
  fuenteUrl: string | null;
  fuenteLinkText: string;
  fechaConsulta: string;
  creditoImagen: string;
  imagenFuenteUrl: string | null;
  imagenFuenteTexto: string;
};

export function calcularFuenteLugar(lugar: LugarDetail): FuenteLugar {
  const tipo = String(lugar?.fuente_tipo || '').toLowerCase();
  const fuente = String(lugar?.fuente_principal || '').trim();
  const esMunicipal = tipo.includes('municipal');
  const prefijo =
    esMunicipal && lugar?.fuente_aprobada
      ? 'Fuente oficial municipal'
      : fuente
        ? 'Fuente de información'
        : 'Información heredada; pendiente de verificación';
  const fuenteUrl = fuente && esUrlHttp(fuente) ? fuente : null;
  const estados: Record<string, string> = {
    verificado_fuente_aprobada: 'Información verificada con una fuente aprobada',
    parcial: 'Información parcialmente verificada',
    no_verificado: 'Información no confirmada',
  };
  const credito = String(lugar?.imagen_credito || '').trim();
  const fuenteImagen = String(lugar?.imagen_fuente || '').trim();
  const imagenFuenteUrl = fuenteImagen && esUrlHttp(fuenteImagen) ? fuenteImagen : null;
  return {
    verificacion: estados[String(lugar?.verification_status || '')] || 'Nivel de verificación no identificado',
    prefijo,
    fuenteUrl,
    fuenteLinkText: fuente.includes('visitponce.com') ? 'Visit Ponce' : 'Ver fuente',
    fechaConsulta: lugar?.fecha_consulta ? String(lugar.fecha_consulta) : '',
    creditoImagen: credito,
    imagenFuenteUrl,
    imagenFuenteTexto: !imagenFuenteUrl && !credito && fuenteImagen ? `Fuente de imagen: ${fuenteImagen}` : '',
  };
}

// ---------------------------------------------------------------------------
// Horario (horariosLugar.js)
// ---------------------------------------------------------------------------

export type Tramo = [string, string];
export type Semana = Record<number, Tramo[]>;

function minutosDesdeMedianoche(horaStr: string | null | undefined): number | null {
  if (!horaStr) return null;
  const [hora, minuto] = String(horaStr).split(':').map(Number);
  if (Number.isNaN(hora) || Number.isNaN(minuto)) return null;
  return hora * 60 + minuto;
}

export function formato12Horas(horaStr: string | null | undefined): string {
  if (!horaStr) return '--:--';
  const [hora, minutos] = String(horaStr).split(':').map(Number);
  if (Number.isNaN(hora) || Number.isNaN(minutos)) return '--:--';
  const ampm = hora >= 12 ? 'PM' : 'AM';
  const h12 = hora % 12 === 0 ? 12 : hora % 12;
  return `${h12}:${String(minutos).padStart(2, '0')} ${ampm}`;
}

export const hora12 = (h: string) => (h === '24:00' ? '12:00 AM' : formato12Horas(h));

/** Líneas del horario de un día (en la web se unen con <br>). */
export function lineasTramos(tramos: Tramo[] | undefined): string[] {
  if (!tramos?.length) return ['Cerrado'];
  return tramos.map(([a, c]) => (a === '00:00' && c === '24:00' ? 'Abierto 24 horas' : `${hora12(a)} – ${hora12(c)}`));
}

export function semanaDesde(lugar: Pick<LugarDetail, 'horario_semanal'>, filas: HorarioLugarRow[] | null): Semana | null {
  const hs = lugar?.horario_semanal;
  if (hs && typeof hs === 'object' && Object.keys(hs).length) {
    const sem: Semana = {};
    for (let d = 0; d < 7; d++) {
      const raw = (hs as Record<string, unknown>)[String(d)];
      const tramos = Array.isArray(raw) ? raw : [];
      sem[d] = tramos
        .filter((t): t is unknown[] => Array.isArray(t) && Boolean(t[0]) && Boolean(t[1]))
        .map((t) => [String(t[0]).slice(0, 5), String(t[1]).slice(0, 5)] as Tramo);
    }
    return sem;
  }
  if (!filas?.length) return null;
  const sem: Semana = {};
  for (let d = 0; d < 7; d++) sem[d] = [];
  for (const f of filas) {
    if (f.diaSemana == null || f.cerrado || f.cerradoTemporalmente) continue;
    const d = Number(f.diaSemana);
    if (!sem[d]) continue;
    if (f.abiertoSiempre) {
      sem[d] = [['00:00', '24:00']];
      continue;
    }
    if (f.apertura && f.cierre) sem[d].push([f.apertura.slice(0, 5), f.cierre.slice(0, 5)]);
  }
  return sem;
}

type EstadoSemana = { abierto: boolean; dia: number; cierre?: string; abre?: string; cuando?: string };

export function estadoSemana(sem: Semana, ahora = new Date()): EstadoSemana {
  const dia = ahora.getDay();
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const m = (h: string) => (minutosDesdeMedianoche(h === '24:00' ? '23:59' : h) ?? 0) + (h === '24:00' ? 1 : 0);
  for (const [a, c] of sem[dia] || []) {
    const ai = m(a);
    const ci = m(c);
    if (ai < ci ? min >= ai && min < ci : min >= ai || min < ci) return { abierto: true, cierre: c, dia };
  }
  for (const [a, c] of sem[(dia + 6) % 7] || []) {
    const ai = m(a);
    const ci = m(c);
    if (ai > ci && min < ci) return { abierto: true, cierre: c, dia };
  }
  const luego = (sem[dia] || []).find(([a]) => m(a) > min);
  if (luego) return { abierto: false, abre: luego[0], cuando: 'hoy', dia };
  for (let i = 1; i <= 7; i++) {
    const d = (dia + i) % 7;
    if ((sem[d] || []).length) return { abierto: false, abre: sem[d][0][0], cuando: i === 1 ? 'mañana' : DIAS_SEMANA[d].toLowerCase(), dia };
  }
  return { abierto: false, dia };
}

export type ColorEstado = 'green' | 'red' | 'amber' | 'orange' | 'gray' | 'blue';

export const COLORES_ESTADO: Record<ColorEstado, { texto: string; icono: string; fondo: string; borde: string; fuerte: string; pill: string; punto: string }> = {
  green: { texto: '#16a34a', icono: '#22c55e', fondo: '#f0fdf4', borde: '#bbf7d0', fuerte: '#166534', pill: '#16a34a', punto: '#22c55e' },
  red: { texto: '#dc2626', icono: '#ef4444', fondo: '#fef2f2', borde: '#fecaca', fuerte: '#991b1b', pill: '#dc2626', punto: '#ef4444' },
  amber: { texto: '#b45309', icono: '#d97706', fondo: '#fffbeb', borde: '#fde68a', fuerte: '#92400e', pill: '#d97706', punto: '#f59e0b' },
  orange: { texto: '#c2410c', icono: '#ea580c', fondo: '#fff7ed', borde: '#fed7aa', fuerte: '#9a3412', pill: '#ea580c', punto: '#f97316' },
  gray: { texto: '#4b5563', icono: '#9ca3af', fondo: '#f9fafb', borde: '#e5e7eb', fuerte: '#1f2937', pill: '#4b5563', punto: '#6b7280' },
  blue: { texto: '#2563eb', icono: '#3b82f6', fondo: '#eff6ff', borde: '#bfdbfe', fuerte: '#1e40af', pill: '#2563eb', punto: '#3b82f6' },
};

export type HorarioLugarVista = {
  titulo: string;
  detalle: string;
  color: ColorEstado;
  mostrarSemana: boolean;
  /** Días en orden Lunes..Domingo */
  dias: Array<{ dia: number; nombre: string; lineas: string[]; esHoy: boolean; vacio: boolean }>;
  hoyEstadoTexto: string;
  sinConfirmar: boolean;
};

function separarResumen(tituloIn: string, detalleIn: string): { titulo: string; detalle: string } {
  const sinFuente = (txt: string) =>
    String(txt || '')
      .split(' · ')
      .filter((p) => !/^verificad/i.test(p.trim()))
      .join(' · ');
  let titulo = sinFuente(tituloIn);
  let detalle = sinFuente(detalleIn);
  const [tituloCorto, ...restoTitulo] = String(titulo || '').split(' · ');
  if (restoTitulo.length) {
    detalle = [restoTitulo.join(' · '), detalle && detalle !== titulo ? detalle : ''].filter(Boolean).join(' · ');
    titulo = tituloCorto;
  }
  return { titulo, detalle: detalle && detalle !== titulo ? detalle : '' };
}

export function calcularHorarioLugar(lugar: LugarDetail, filas: HorarioLugarRow[] | null, ahora = new Date()): HorarioLugarVista {
  const estadoOperativo = normalizarTexto(lugar?.estado_operativo);
  const temporalmenteCerrado = Boolean(lugar?.cerradoTemporalmente) || estadoOperativo === 'temporarily_closed';
  const certeza = normalizarTexto(lugar?.certeza_horario);
  const sinConfirmar = /no_?confirmad|inferid|conflicto|no confirmado/.test(`${certeza} ${normalizarTexto(lugar?.fe_mensaje_horario)}`);
  const siempre = lugar?.abiertoSiempre === true || lugar?.abiertoSiempre === 'true';
  const sem: Semana | null = siempre
    ? Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['00:00', '24:00'] as Tramo]]))
    : semanaDesde(lugar, filas);
  const conHorario = Boolean(sem && Object.values(sem).some((t) => t.length));

  const vacio: HorarioLugarVista = {
    titulo: '',
    detalle: '',
    color: 'gray',
    mostrarSemana: false,
    dias: [],
    hoyEstadoTexto: '',
    sinConfirmar,
  };

  if (temporalmenteCerrado) {
    return { ...vacio, ...separarResumen('Cerrado temporalmente', 'Confirma antes de ir'), color: 'orange' };
  }
  if (!conHorario || !sem) {
    return { ...vacio, ...separarResumen('Horario no confirmado', 'Confirma antes de ir'), color: 'gray' };
  }

  const est = estadoSemana(sem, ahora);
  let detalle = '';
  if (siempre) detalle = 'Abierto las 24 horas';
  else if (est.abierto && est.cierre) detalle = `Cierra a las ${hora12(est.cierre)}`;
  else if (est.abre) detalle = `Abre ${est.cuando} a las ${hora12(est.abre)}`;
  const detalleArriba = sinConfirmar ? [detalle, 'Horario sin confirmar'].filter(Boolean).join(' · ') : detalle;
  const color: ColorEstado = est.abierto ? 'green' : 'red';
  const resumen = separarResumen(est.abierto ? 'Abierto ahora' : 'Cerrado ahora', detalleArriba);

  const orden = [1, 2, 3, 4, 5, 6, 0];
  return {
    ...resumen,
    color,
    mostrarSemana: true,
    sinConfirmar,
    hoyEstadoTexto: `${est.abierto ? 'Abierto ahora' : 'Cerrado ahora'}${detalle ? ` · ${detalle}` : ''}`,
    dias: orden.map((d) => ({
      dia: d,
      nombre: DIAS_SEMANA[d],
      lineas: lineasTramos(sem[d]),
      esHoy: d === est.dia,
      vacio: !(sem[d] || []).length,
    })),
  };
}

// ---------------------------------------------------------------------------
// Listado (lugares.js)
// ---------------------------------------------------------------------------

export const CATEGORIA_ICONO: Record<string, string> = {
  'naturaleza y aventura': 'leaf',
  'parques, plazas y paseos': 'tree',
  'museos y cultura': 'landmark',
  'monumentos y arte publico': 'monument',
  'historia y patrimonio': 'chess-rook',
  'sitios religiosos historicos': 'church',
  'recreacion y deportes': 'person-running',
  'rutas y experiencias': 'route',
};

export const CATEGORIA_CORTA: Record<string, string> = {
  'naturaleza y aventura': 'Naturaleza',
  'parques, plazas y paseos': 'Parques y plazas',
  'museos y cultura': 'Museos',
  'monumentos y arte publico': 'Monumentos',
  'historia y patrimonio': 'Historia',
  'sitios religiosos historicos': 'Religioso',
  'recreacion y deportes': 'Recreación',
  'rutas y experiencias': 'Rutas',
};

export function etiquetaCategoria(nombre: string): { texto: string; icono: string } {
  const clave = normalizarTexto(nombre);
  return { texto: CATEGORIA_CORTA[clave] || nombre, icono: CATEGORIA_ICONO[clave] || 'location-dot' };
}

export type EstiloEtiqueta = 'neutro' | 'buena' | 'precaucion' | 'gris';

export const ETIQUETA_ESTILO: Record<EstiloEtiqueta, { fondo: string; borde: string; texto: string }> = {
  neutro: { fondo: '#f4f9fb', borde: '#d7edf3', texto: '#1e6f86' },
  buena: { fondo: '#ecf8ef', borde: '#22a05266', texto: '#166534' },
  precaucion: { fondo: '#fff6e8', borde: '#f59e0b66', texto: '#92400e' },
  gris: { fondo: '#f5f5f5', borde: '#e5e5e5', texto: '#6b7280' },
};

export function esLugarGratis(lugar: { gratis?: unknown; precioEntrada?: unknown }): boolean {
  return esVerdadero(lugar?.gratis) || String(lugar?.precioEntrada ?? '').trim().toLowerCase() === 'gratis';
}

export function formatPrecioListado(lugar: { fe_mensaje_admision?: unknown; gratis?: unknown; precioEntrada?: unknown }): string {
  const mensajeFrontend = String(lugar?.fe_mensaje_admision || '').trim();
  if (mensajeFrontend) {
    if (mensajeFrontend.toUpperCase() === 'GRATIS') return 'Gratis';
    return mensajeFrontend;
  }
  if (esLugarGratis(lugar)) return 'Gratis';
  const raw = String(lugar?.precioEntrada ?? '').trim();
  if (!raw) return 'Precio no confirmado';
  const numeric = Number(raw.replace(/[^0-9.-]/g, ''));
  if (Number.isFinite(numeric) && numeric > 0) return `$${numeric.toFixed(2)}`;
  if (Number.isFinite(numeric) && numeric <= 0) return 'Precio no confirmado';
  return raw;
}

/** etiquetaPrecioLugar de lugares.js */
export function etiquetaPrecioListado(lugar: { fe_mensaje_admision?: unknown; gratis?: unknown; precioEntrada?: unknown }): {
  texto: string;
  estilo: EstiloEtiqueta;
} {
  const texto = String(formatPrecioListado(lugar) || '').trim();
  const n = normalizarTexto(texto);
  const sinConfirmar = n.includes('no confirmado') || n.includes('sin confirmar');
  if (!texto || n.startsWith('precio no confirmado')) return { texto: 'Precio no confirmado', estilo: 'gris' };
  if (n.startsWith('gratis') || n.startsWith('sin costo')) {
    return sinConfirmar ? { texto: 'Gratis · sin confirmar', estilo: 'precaucion' } : { texto: 'Gratis', estilo: 'buena' };
  }
  let corto = texto.split('·')[0].replace(/\s*\(.*$/, '').trim();
  if (/^(precio )?segun/.test(normalizarTexto(corto))) corto = 'Precio varía';
  else if (corto.length > 20) corto = 'Ver precio';
  return { texto: corto, estilo: sinConfirmar ? 'precaucion' : 'neutro' };
}

/** etiquetaPrecio de cardLugarSlide.js (tarjeta de carrusel "cerca de") */
export function etiquetaPrecioSlide(lugar: { fe_mensaje_admision?: unknown; gratis?: unknown }): { texto: string; estilo: EstiloEtiqueta } {
  const msg = String(lugar?.fe_mensaje_admision || '').trim();
  const n = normalizarTexto(msg);
  const sinConfirmar = n.includes('no confirmado') || n.includes('sin confirmar');
  if ((!msg && lugar?.gratis === true) || ((n.startsWith('gratis') || n.startsWith('sin costo')) && !sinConfirmar)) {
    return { texto: 'Gratis', estilo: 'buena' };
  }
  if (n.startsWith('gratis') || n.startsWith('sin costo')) return { texto: 'Gratis · sin confirmar', estilo: 'precaucion' };
  if (!msg || n.startsWith('precio no confirmado')) return { texto: 'Precio no confirmado', estilo: 'gris' };
  let corto = msg.split('·')[0].replace(/\s*\(.*$/, '').trim();
  if (/^(precio )?segun/.test(normalizarTexto(corto))) corto = 'Precio varía';
  else if (corto.length > 20) corto = 'Ver precio';
  return { texto: corto, estilo: sinConfirmar ? 'precaucion' : 'neutro' };
}

export function nivelCertezaHorario(
  lugar: { certeza_horario?: unknown; fe_mensaje_horario?: unknown },
  tieneHorario: boolean
): 'confirmado' | 'tentativo' | 'sin_datos' {
  if (!tieneHorario) return 'sin_datos';
  const certeza = normalizarTexto(lugar?.certeza_horario);
  const mensaje = normalizarTexto(lugar?.fe_mensaje_horario);
  if (mensaje.includes('no confirmado') || certeza.includes('inferid') || certeza.includes('no_confirmado') || certeza.includes('conflicto')) {
    return 'tentativo';
  }
  if (certeza.includes('municipal') || certeza.includes('operador') || certeza.includes('publicado')) return 'confirmado';
  return 'sin_datos';
}

/** pillEstadoLugar + fila de horario de crearCardLugar (lugares.js) */
export function notaHorarioListado(lugar: LugarListadoItem): { texto: string; color: string; icono: string; fuerte: boolean } {
  const estadoOperativo = normalizarTexto(lugar.estado_operativo);
  if (lugar.cerradoTemporalmente || estadoOperativo === 'temporarily_closed') {
    return { texto: 'Cerrado temporalmente', color: '#dc2626', icono: 'triangle-exclamation', fuerte: true };
  }
  if (lugar.estado === 'siempre abierto' || lugar.abiertoSiempre) {
    return { texto: 'Abierto siempre', color: '#1e6f86', icono: 'infinity', fuerte: true };
  }
  if (lugar.estadoHorarioNivel === 'confirmado') {
    return lugar.abiertoAhora
      ? { texto: 'Abierto ahora', color: '#16803c', icono: 'clock', fuerte: true }
      : { texto: 'Cerrado ahora', color: '#dc2626', icono: 'clock', fuerte: true };
  }
  const msg = String(lugar.fe_mensaje_horario || '').trim();
  let texto = 'Horario no confirmado';
  if (/sin horario establecido/i.test(msg)) texto = 'Sin horario fijo';
  else if (lugar.estadoHorarioNivel === 'tentativo') texto = lugar.abiertoAhora ? 'Quizás abierto · Confirma' : 'Quizás cerrado · Confirma';
  return { texto, color: '#6b7280', icono: 'clock', fuerte: false };
}

/** Reportes de la gente (reportesLugar.js) */
export function haceCuanto(iso: string): string {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
}
