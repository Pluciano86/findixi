// public/js/filtrosComerciosUI.js
// Botones de filtros del listado de comercios con el mismo estilo que lugares y playas.
// No cambia la lógica del listado: maneja los controles originales (escondidos en el HTML)
// y les avisa con un evento "change", igual que si la persona los hubiera usado.

const $ = (id) => document.getElementById(id);

const selectCategoria = $('filtro-subcategoria');
const selectOrden = $('filtro-orden');
const checkAbierto = $('filtro-abierto');
const checkFavoritos = $('filtro-favoritos');
const checkDestacados = $('filtro-destacados');

const fila = $('chipsCategoriasComercios');
const btnCercania = $('btnCercaniaComercios');
const pillAbierto = $('pillAbiertoComercios');
const pillFavoritos = $('pillFavoritosComercios');
const pillDestacados = $('pillDestacadosComercios');

const AZUL = { on: '#3ea6c4', texto: '#1e6f86', borde: '#d7edf3' };
const VERDE = '#22a052';

const ICONOS = [
  [/restaurant|comida|food|almuerzo|cena/, 'fa-solid fa-utensils'],
  [/food ?truck/, 'fa-solid fa-truck'],
  [/coffee|cafe|caf[eé]/, 'fa-solid fa-mug-hot'],
  [/bar|jangueo|discoteca|pub/, 'fa-solid fa-martini-glass'],
  [/panader|reposter|dulce|postre|helad|antojit/, 'fa-solid fa-cookie-bite'],
  [/pizza/, 'fa-solid fa-pizza-slice'],
  [/barber|est[eé]tica|salon|sal[oó]n|belleza|u[nñ]as/, 'fa-solid fa-scissors'],
  [/gimnas|gym|fitness/, 'fa-solid fa-dumbbell'],
  [/playground|ni[nñ]os|parque/, 'fa-solid fa-child-reaching'],
  [/dispensari|farmac/, 'fa-solid fa-prescription-bottle-medical'],
  [/tienda|ropa|accesorio|boutique/, 'fa-solid fa-bag-shopping'],
  [/hotel|hosped|airbnb/, 'fa-solid fa-bed'],
  [/servicio/, 'fa-solid fa-screwdriver-wrench'],
];
const norm = (v = '') => String(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const iconoDe = (texto) => (ICONOS.find(([re]) => re.test(norm(texto))) || [null, 'fa-solid fa-store'])[1];

function estilo(boton, activo, colorOn = AZUL.on) {
  if (!boton) return;
  boton.setAttribute('aria-pressed', activo ? 'true' : 'false');
  boton.style.background = activo ? colorOn : '#fff';
  boton.style.color = activo ? '#fff' : AZUL.texto;
  boton.style.borderColor = activo ? colorOn : AZUL.borde;
}

function avisar(control) {
  control?.dispatchEvent(new Event('change', { bubbles: true }));
}

function pastilla(texto, icono, activo, alTocar) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[14px] font-medium whitespace-nowrap transition';
  if (icono) {
    const i = document.createElement('i');
    i.className = `${icono} text-[13px]`;
    i.setAttribute('aria-hidden', 'true');
    b.appendChild(i);
  }
  const s = document.createElement('span');
  s.textContent = texto;
  b.appendChild(s);
  estilo(b, activo);
  b.addEventListener('click', alTocar);
  return b;
}

// ---------- Categorías: una fila + "Ver más" ----------
function opcionesCategoria() {
  if (!selectCategoria) return [];
  return [...selectCategoria.options].filter((o) => o.value !== '').map((o) => ({ valor: o.value, texto: o.textContent.trim() }));
}

function elegirCategoria(valor) {
  if (!selectCategoria || selectCategoria.value === valor) return;
  selectCategoria.value = valor;
  avisar(selectCategoria);
  pintarCategorias();
}

function pintarCategorias() {
  if (!fila || !selectCategoria) return;
  const actual = selectCategoria.value || '';
  const opciones = opcionesCategoria();
  if (!opciones.length) {
    fila.replaceChildren();
    fila.classList.add('hidden');
    return;
  }
  fila.classList.remove('hidden');

  const textoTodas = selectCategoria.options[0]?.textContent.trim() || 'Todas';
  const todas = pastilla(/todas/i.test(textoTodas) ? 'Todas' : textoTodas, null, !actual, () => elegirCategoria(''));
  const verMas = pastilla('Ver más', 'fa-solid fa-chevron-down', false, abrirLista);
  fila.replaceChildren(todas, verMas);

  const cabe = () => fila.scrollWidth <= fila.clientWidth + 1;
  const visibles = [];
  for (const o of opciones) {
    const b = pastilla(o.texto, iconoDe(o.texto), actual === o.valor, () => elegirCategoria(actual === o.valor ? '' : o.valor));
    fila.insertBefore(b, verMas);
    if (cabe()) visibles.push(o.valor);
    else b.remove();
  }
  // Si la elegida no cabe, "Ver más" muestra su nombre
  if (actual && !visibles.includes(actual)) {
    const elegida = opciones.find((o) => o.valor === actual);
    if (elegida) {
      verMas.querySelector('span').textContent = elegida.texto;
      estilo(verMas, true);
      while (!cabe() && fila.children.length > 2) fila.children[fila.children.length - 2].remove();
    }
  } else if (visibles.length === opciones.length) {
    verMas.remove();
  }
}

function abrirLista() {
  document.getElementById('hojaCategoriasComercios')?.remove();
  const actual = selectCategoria?.value || '';
  const fondo = document.createElement('div');
  fondo.id = 'hojaCategoriasComercios';
  fondo.className = 'fixed inset-0 z-[100] flex items-end justify-center';
  fondo.style.background = 'rgba(0,0,0,.45)';
  const hoja = document.createElement('div');
  hoja.className = 'w-full max-w-md bg-white rounded-t-3xl shadow-xl p-4 pb-6 max-h-[75vh] overflow-y-auto';
  hoja.setAttribute('role', 'dialog');
  hoja.setAttribute('aria-modal', 'true');

  const cabeza = document.createElement('div');
  cabeza.className = 'flex items-center justify-between mb-2';
  const h = document.createElement('h2');
  h.className = 'text-lg font-semibold text-gray-900';
  h.textContent = 'Categorías';
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'w-9 h-9 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center';
  x.setAttribute('aria-label', 'Cerrar');
  x.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
  cabeza.append(h, x);
  hoja.appendChild(cabeza);

  const cerrar = () => fondo.remove();
  const filaLista = (texto, icono, activo, valor) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left text-[16px] font-medium';
    b.style.background = activo ? '#f4f9fb' : 'transparent';
    b.style.color = activo ? AZUL.texto : '#374151';
    const ic = document.createElement('span');
    ic.className = 'w-9 h-9 rounded-full flex items-center justify-center shrink-0';
    ic.style.background = '#f4f9fb';
    ic.style.color = AZUL.texto;
    ic.innerHTML = `<i class="${icono}" aria-hidden="true"></i>`;
    const n = document.createElement('span');
    n.className = 'flex-1';
    n.textContent = texto;
    b.append(ic, n);
    if (activo) {
      const ok = document.createElement('i');
      ok.className = 'fa-solid fa-check text-[#3ea6c4]';
      b.appendChild(ok);
    }
    b.addEventListener('click', () => {
      cerrar();
      elegirCategoria(valor);
    });
    return b;
  };
  hoja.appendChild(filaLista('Todas', 'fa-solid fa-border-all', !actual, ''));
  for (const o of opcionesCategoria()) hoja.appendChild(filaLista(o.texto, iconoDe(o.texto), actual === o.valor, o.valor));

  fondo.appendChild(hoja);
  fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
  x.addEventListener('click', cerrar);
  document.body.appendChild(fondo);
}

// ---------- Por cercanía y los tres filtros de abajo ----------
function pintarEstados() {
  estilo(btnCercania, selectOrden?.value === 'ubicacion');
  estilo(pillAbierto, !!checkAbierto?.checked, VERDE);
  estilo(pillFavoritos, !!checkFavoritos?.checked);
  estilo(pillDestacados, !!checkDestacados?.checked);
}

btnCercania?.addEventListener('click', () => {
  if (!selectOrden) return;
  // Encendido: ordena por cercanía (pide la ubicación si hace falta). Apagado: orden alfabético.
  selectOrden.value = selectOrden.value === 'ubicacion' ? 'az' : 'ubicacion';
  avisar(selectOrden);
  pintarEstados();
});

const alternar = (check) => () => {
  if (!check) return;
  check.checked = !check.checked;
  avisar(check);
  pintarEstados();
};
pillAbierto?.addEventListener('click', alternar(checkAbierto));
pillFavoritos?.addEventListener('click', alternar(checkFavoritos));
pillDestacados?.addEventListener('click', alternar(checkDestacados));

// El listado cambia estos controles por su cuenta (ubicación, inicio de sesión, idioma…):
// se repintan los botones cuando cambian las opciones y cada poco tiempo por si cambió un valor.
if (selectCategoria) {
  new MutationObserver(() => pintarCategorias()).observe(selectCategoria, { childList: true });
}
let ultimo = '';
setInterval(() => {
  const ahora = [selectOrden?.value, checkAbierto?.checked, checkFavoritos?.checked, checkDestacados?.checked, selectCategoria?.value].join('|');
  if (ahora !== ultimo) {
    ultimo = ahora;
    pintarEstados();
    pintarCategorias();
  }
}, 600);

let anchoFila = 0;
if (fila && 'ResizeObserver' in window) {
  new ResizeObserver(([e]) => {
    const a = Math.round(e.contentRect.width);
    if (a && a !== anchoFila) {
      anchoFila = a;
      pintarCategorias();
    }
  }).observe(fila);
}
document.fonts?.ready?.then(pintarCategorias);

pintarEstados();
pintarCategorias();
