// Reportes de la gente en el perfil de un lugar.
//  - Arriba (debajo del estado del horario): aviso si alguien reportó en las últimas 24 h
//    que está cerrado, o que el horario o el precio son otros.
//  - En la tarjeta del horario: botones "Está cerrado", "El horario es otro", "El precio es otro".
// Sin cuenta. Una misma persona no puede repetir el mismo reporte por 6 horas.

const FUNCION = '/.netlify/functions/lugar-reportes';
const ESPERA_MS = 6 * 3600 * 1000;

const TIPOS = {
  cerrado: { boton: 'Está cerrado', corto: 'Cerrado', icono: 'fa-solid fa-door-closed', aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que está cerrado` },
  horario_distinto: { boton: 'El horario es otro', corto: 'Otro horario', icono: 'fa-regular fa-clock', aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que el horario es otro` },
  precio_distinto: { boton: 'El precio es otro', corto: 'Otro precio', icono: 'fa-solid fa-ticket', aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que el precio es otro` },
};

function haceCuanto(iso) {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
}

function el(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}

const claveLocal = (id, tipo) => `findixi:reporteLugar:${id}:${tipo}`;
function yaReportado(id, tipo) {
  try { return Date.now() - Number(localStorage.getItem(claveLocal(id, tipo)) || 0) < ESPERA_MS; } catch { return false; }
}
function marcarReportado(id, tipo) {
  try { localStorage.setItem(claveLocal(id, tipo), String(Date.now())); } catch { /* sin almacenamiento */ }
}

async function obtener(id) {
  try {
    const r = await fetch(`${FUNCION}?id=${encodeURIComponent(id)}`);
    if (!r.ok) return {};
    return (await r.json())?.data || {};
  } catch { return {}; }
}

function pintarAviso(contenedor, datos) {
  if (!contenedor) return;
  contenedor.replaceChildren();
  const orden = ['cerrado', 'horario_distinto', 'precio_distinto'].filter((t) => datos[t]?.cantidad);
  if (!orden.length) { contenedor.classList.add('hidden'); return; }
  contenedor.classList.remove('hidden');
  for (const tipo of orden) {
    const d = datos[tipo];
    const caja = el('div', 'flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-left text-sm text-amber-800');
    caja.append(el('i', 'fa-solid fa-triangle-exclamation mt-0.5'));
    const texto = el('div');
    texto.append(el('p', 'font-semibold', TIPOS[tipo].aviso(d.cantidad)));
    texto.append(el('p', 'text-xs text-amber-700', `Último reporte ${haceCuanto(d.ultimo)} · Confirma antes de ir`));
    caja.append(texto);
    contenedor.append(caja);
  }
}

function pintarBotones(contenedor, idLugar, alReportar) {
  if (!contenedor) return;
  contenedor.replaceChildren();
  const titulo = el('p', 'text-sm font-medium text-gray-600 text-center mb-2', '¿Fuiste y algo es distinto? Avísanos');
  // Los tres en una sola línea, del mismo ancho
  const fila = el('div', 'grid grid-cols-3 gap-1.5');
  const gracias = el('p', 'hidden text-sm text-green-700 text-center mt-2', '¡Gracias! Lo vamos a verificar.');
  for (const [tipo, info] of Object.entries(TIPOS)) {
    const b = el('button', 'w-full min-w-0 inline-flex items-center justify-center gap-1 rounded-full border border-[#d7edf3] bg-white px-1.5 py-1.5 text-[13px] font-medium text-[#1e6f86] whitespace-nowrap hover:bg-[#f4f9fb] disabled:opacity-50');
    b.type = 'button';
    b.append(el('i', `${info.icono} text-[12px]`), el('span', 'truncate', info.corto));
    b.setAttribute('aria-label', info.boton);
    if (yaReportado(idLugar, tipo)) { b.disabled = true; b.title = 'Ya lo reportaste'; }
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const r = await fetch(FUNCION, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: Number(idLugar), tipo }),
        });
        if (!r.ok) throw new Error(String(r.status));
        marcarReportado(idLugar, tipo);
        gracias.classList.remove('hidden');
        alReportar?.();
      } catch {
        b.disabled = false;
        gracias.textContent = 'No se pudo enviar. Intenta otra vez.';
        gracias.className = 'text-sm text-red-600 text-center mt-2';
      }
    });
    fila.append(b);
  }
  contenedor.append(titulo, fila, gracias);
}

export async function renderReportesLugar(idLugar, { aviso, botones } = {}) {
  if (!idLugar) return;
  const refrescar = async () => pintarAviso(aviso, await obtener(idLugar));
  pintarBotones(botones, idLugar, refrescar);
  await refrescar();
}
