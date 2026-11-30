import { supabase } from '../shared/supabaseClient.js';
import { resolvePath } from '../shared/pathResolver.js';

const tablaMobile = document.getElementById('tabla-mobile');
const filtroNombre = document.getElementById('search-nombre');
const filtroMunicipio = document.getElementById('search-municipio');
const filtroTipo = document.getElementById('search-tipo');

const PLACEHOLDER_FOTO = 'https://placehold.co/80x80?text=User';
const APP_ADMIN_ROLES = new Set(['admin', 'superadmin', 'app_admin', 'app_superadmin', 'owner', 'app_owner']);

let usuariosOriginales = [];
let comerciosModal = [];
let comerciosSeleccionados = new Set();

const modalCrear = document.getElementById('modalCrearUsuario');
const btnNuevoUsuario = document.getElementById('btnNuevoUsuario');
const btnCerrarModal = document.getElementById('btnCerrarModal');
const btnCancelarCrear = document.getElementById('btnCancelarCrear');
const btnConfirmarCrear = document.getElementById('btnConfirmarCrear');
const inputNombre = document.getElementById('nuevoNombre');
const inputEmail = document.getElementById('nuevoEmail');
const inputPassword = document.getElementById('nuevoPassword');
const btnTogglePassword = document.getElementById('togglePassword');
const checkForcePassword = document.getElementById('forcePasswordChange');
const inputBuscarComercio = document.getElementById('buscarComercioModal');
const listaComerciosModal = document.getElementById('listaComerciosModal');
const contadorComercios = document.getElementById('contadorComercios');
const crearUsuarioError = document.getElementById('crearUsuarioError');

function formatearFecha(iso) {
  if (!iso) return '—';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleDateString('es-PR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function normalizarRol(valor = '') {
  return String(valor || '').trim();
}

function formatearRol(rolRaw = '') {
  const raw = normalizarRol(rolRaw);
  if (!raw) return 'regular';

  const key = raw.toLowerCase();
  const map = {
    admin: 'admin',
    superadmin: 'superadmin',
    app_admin: 'admin app',
    app_superadmin: 'superadmin app',
    owner: 'owner',
    app_owner: 'owner app',
    dueno: 'dueno',
    dueño: 'dueno',
    comercio_admin: 'admin comercio',
    comercio_editor: 'editor comercio',
    colaborador: 'colaborador',
    'colaborador de comercio': 'colaborador',
    regular: 'regular',
  };

  return map[key] || raw.replaceAll('_', ' ');
}

function formatearRolApp(rolRaw = '') {
  const key = normalizarRol(rolRaw).toLowerCase();
  if (!key) return 'admin app';
  if (['superadmin', 'app_superadmin'].includes(key)) return 'superadmin app';
  if (['owner', 'app_owner'].includes(key)) return 'owner app';
  return 'admin app';
}

function formatearRolComercio(rolRaw = '') {
  const key = normalizarRol(rolRaw).toLowerCase();
  if (!key) return 'regular';

  if (['dueno', 'dueño', 'owner', 'admin', 'comercio_admin'].includes(key)) {
    return 'admin comercio';
  }

  if (['editor', 'comercio_editor', 'colaborador', 'colaborador de comercio'].includes(key)) {
    return 'editor comercio';
  }

  return formatearRol(rolRaw);
}

function esAdminApp(usuario) {
  const rol = normalizarRol(usuario.rol_app).toLowerCase();
  return APP_ADMIN_ROLES.has(rol);
}

function obtenerRolesComercio(usuario) {
  if (!Array.isArray(usuario.comercios)) return [];
  const unicos = new Set();
  usuario.comercios.forEach((comercio) => {
    const rol = normalizarRol(comercio?.rol);
    if (rol) unicos.add(rol);
  });
  return Array.from(unicos);
}

function obtenerRolPrincipalComercio(usuario) {
  const roles = obtenerRolesComercio(usuario);
  if (!roles.length) return '';

  const priority = [
    'dueño',
    'dueno',
    'owner',
    'admin',
    'comercio_admin',
    'comercio_editor',
    'colaborador',
    'colaborador de comercio',
  ];

  const lowerRoles = roles.map((r) => normalizarRol(r).toLowerCase());
  for (const key of priority) {
    const idx = lowerRoles.indexOf(key);
    if (idx !== -1) return roles[idx];
  }

  return roles[0];
}

function obtenerRolPrincipal(usuario) {
  if (esAdminApp(usuario)) {
    return { tipo: 'admin-app', texto: formatearRolApp(usuario.rol_app) };
  }

  const rolComercio = obtenerRolPrincipalComercio(usuario);
  if (rolComercio) {
    return { tipo: 'rol-comercio', texto: formatearRolComercio(rolComercio) };
  }

  return { tipo: 'regular', texto: 'regular' };
}

function obtenerBadges(usuario) {
  const rol = obtenerRolPrincipal(usuario);
  if (rol.tipo === 'admin-app') {
    return [{
      tipo: 'admin-app',
      texto: rol.texto,
      clase: 'bg-amber-100 text-amber-800'
    }];
  }

  if (rol.tipo === 'rol-comercio') {
    return [{
      tipo: 'rol-comercio',
      texto: rol.texto,
      clase: 'bg-sky-100 text-sky-800'
    }];
  }

  return [{
    tipo: 'regular',
    texto: 'regular',
    clase: 'bg-slate-100 text-slate-600'
  }];
}

function renderizarBadges(badges) {
  if (!badges?.length) return '';
  return badges
    .map((b) => `<span class="px-2 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${b.clase}">
      ${b.texto || ''}
    </span>`)
    .join('');
}

function renderizarBadgesCorner(badges) {
  if (!badges?.length) return '';
  return badges
    .map((b) => `<span class="px-3 py-1 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${b.clase}">
      ${b.texto || ''}
    </span>`)
    .join('');
}

function crearTarjeta(usuario) {
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tarjeta = document.createElement('div');
  const perfilUrl = resolvePath(`usuarioPerfil.html?id=${usuario.id}`);
  tarjeta.className = 'usuario-card flex gap-3 items-center rounded-2xl bg-white border border-slate-200 p-2.5 shadow-sm hover:border-[#3ea6c4]';
  const nombreCompleto = `${usuario.nombre || ''} ${usuario.apellido || ''}`.trim() || 'Sin nombre';
  const comercios = (usuario.comercios || []).map((c) => c.nombre).filter(Boolean);
  const detalle = [usuario.municipio && usuario.municipio !== '—' ? usuario.municipio : '', `desde ${formatearFecha(usuario.creado_en)}`].filter(Boolean).join(' · ');
  tarjeta.innerHTML = `
    <a href="${perfilUrl}" class="flex gap-3 items-center min-w-0 flex-1">
    <img src="${esc(usuario.imagen || PLACEHOLDER_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${PLACEHOLDER_FOTO}'" class="avatar-circle-lg bg-slate-100">
    <div class="min-w-0 flex-1">
      <p class="text-[15px] font-semibold text-[#023047] truncate">${esc(nombreCompleto)}</p>
      <p class="text-[12px] text-slate-500 truncate">${esc(usuario.email || 'Sin email')}</p>
      <p class="text-[12px] text-slate-400 truncate">${esc(detalle)}</p>
      <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">${obtenerBadges(usuario).map((b) => `<span class="rounded-full px-2 py-0.5 ${b.clase}">${esc(b.texto)}</span>`).join('')}${pidenBorrar.has(usuario.id) ? '<span class="rounded-full px-2 py-0.5 bg-red-100 text-red-700">Pide borrar su cuenta</span>' : ''}${comercios.length ? `<span class="rounded-full px-2 py-0.5 bg-slate-50 text-slate-600 truncate max-w-[200px]"><i class="fas fa-store mr-1"></i>${esc(comercios.length > 1 ? `${comercios[0]} +${comercios.length - 1}` : comercios[0])}</span>` : ''}</div>
    </div>
    </a>
    <div class="flex flex-col gap-1.5 shrink-0">
      <a href="${perfilUrl}" class="chip border border-slate-200 text-slate-600 justify-center"><i class="fas fa-eye"></i>Ver</a>
      <a href="${perfilUrl}&edit=1" class="chip bg-[#023047] text-white justify-center"><i class="fas fa-pen"></i>Editar</a>
    </div>`;
  return tarjeta;
}

function mostrarError(mensaje) {
  tablaMobile.innerHTML = `<p class="text-red-500 text-center">${mensaje}</p>`;
}

// Los usuarios no se borran desde aquí (regla: nunca borrar datos).

function ordenarUsuariosParaVista(lista = []) {
  return [...lista].sort((a, b) => {
    const aAdmin = esAdminApp(a) ? 1 : 0;
    const bAdmin = esAdminApp(b) ? 1 : 0;
    if (aAdmin !== bAdmin) return bAdmin - aAdmin;

    const aNombre = `${a.nombre || ''} ${a.apellido || ''}`.trim().toLowerCase();
    const bNombre = `${b.nombre || ''} ${b.apellido || ''}`.trim().toLowerCase();
    return aNombre.localeCompare(bNombre, 'es');
  });
}

function renderizarUsuarios(lista) {
  if (!lista.length) {
    tablaMobile.innerHTML = '<p class="text-center text-[14px] text-slate-500 py-10">No hay usuarios con estos filtros.</p>';
    pintarFiltros();
    return;
  }

  const listaOrdenada = ordenarUsuariosParaVista(lista);

  tablaMobile.innerHTML = '';

  listaOrdenada.forEach(usuario => {
    tablaMobile.appendChild(crearTarjeta(usuario));
  });

  pintarFiltros();
}

function aplicarFiltros() {
  const texto = (filtroNombre?.value || '').trim().toLowerCase();
  const municipioSeleccionado = filtroMunicipio?.value || '';
  const tipoSeleccionado = filtroTipo?.value || '';

  const filtrados = usuariosOriginales.filter(usuario => {
    const nombreCompleto = `${usuario.nombre || ''} ${usuario.apellido || ''}`.toLowerCase();
    const email = (usuario.email || '').toLowerCase();
    const coincideNombre = !texto || nombreCompleto.includes(texto) || email.includes(texto);

    const coincideMunicipio = !municipioSeleccionado || usuario.municipio === municipioSeleccionado;

    const coincideTipo = cumpleTipo(usuario, tipoSeleccionado);

    return coincideNombre && coincideMunicipio && coincideTipo;
  });

  renderizarUsuarios(filtrados);
}

const TIPOS = [['', 'Todos'], ['admins-app', 'Admins de Findixi'], ['con-comercio', 'Con comercio'], ['regulares', 'Regulares'], ['borrar', 'Piden borrar su cuenta']];
let pidenBorrar = new Map();
function cumpleTipo(usuario, tipo) {
  if (tipo === 'regulares') return !esAdminApp(usuario) && obtenerRolesComercio(usuario).length === 0;
  if (tipo === 'admins-app') return esAdminApp(usuario);
  if (tipo === 'con-comercio') return obtenerRolesComercio(usuario).length > 0;
  if (tipo === 'borrar') return pidenBorrar.has(usuario.id);
  return true;
}
function pintarFiltros() {
  const cont = document.getElementById('filtros');
  if (!cont) return;
  cont.innerHTML = TIPOS.filter(([v]) => v !== 'borrar' || pidenBorrar.size).map(([v, t]) => `<button type="button" class="filtro" data-tipo="${v}" aria-pressed="${(filtroTipo?.value || '') === v}">${t}<small>${usuariosOriginales.filter((u) => cumpleTipo(u, v)).length}</small></button>`).join('');
  const r = document.getElementById('resumen');
  if (r) r.textContent = `${usuariosOriginales.length} usuarios · ${usuariosOriginales.filter((u) => cumpleTipo(u, 'con-comercio')).length} con comercio`;
}
document.getElementById('filtros')?.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-tipo]');
  if (!b || !filtroTipo) return;
  filtroTipo.value = b.dataset.tipo;
  aplicarFiltros();
});

function inicializarFiltros() {
  [filtroNombre, filtroMunicipio, filtroTipo].forEach(control => {
    if (!control) return;
    control.addEventListener('input', aplicarFiltros);
    control.addEventListener('change', aplicarFiltros);
  });
}

function toggleModalCrear(show = false) {
  if (!modalCrear) return;
  modalCrear.classList.toggle('hidden', !show);
  modalCrear.classList.toggle('flex', show);
  if (!show) resetModalCrear();
}

function resetModalCrear() {
  [inputNombre, inputEmail, inputPassword, inputBuscarComercio].forEach(inp => {
    if (inp) inp.value = '';
  });
  if (checkForcePassword) checkForcePassword.checked = false;
  comerciosSeleccionados = new Set();
  actualizarContadorComercios();
  renderizarListaComercios();
  mostrarErrorCrear('');
}

function mostrarErrorCrear(mensaje = '') {
  if (!crearUsuarioError) return;
  if (!mensaje) {
    crearUsuarioError.classList.add('hidden');
    crearUsuarioError.textContent = '';
  } else {
    crearUsuarioError.classList.remove('hidden');
    crearUsuarioError.textContent = mensaje;
  }
}

function actualizarContadorComercios() {
  if (contadorComercios) contadorComercios.textContent = `Seleccionados: ${comerciosSeleccionados.size}`;
}

function normalizarTexto(str = '') {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function renderizarListaComercios(filtro = '') {
  if (!listaComerciosModal) return;
  const term = normalizarTexto(filtro.trim());
  listaComerciosModal.innerHTML = '';

  const listaFiltrada = comerciosModal.filter(c =>
    normalizarTexto(c.nombre).includes(term)
  );

  if (!listaFiltrada.length) {
    listaComerciosModal.innerHTML = '<p class="p-3 text-sm text-gray-500">No hay comercios que coincidan</p>';
    actualizarContadorComercios();
    return;
  }

  listaFiltrada.forEach(comercio => {
    const label = document.createElement('label');
    label.className = 'flex items-center justify-between px-3 py-2 hover:bg-gray-50';

    const left = document.createElement('div');
    left.className = 'flex items-center gap-2';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = comercio.id;
    checkbox.checked = comerciosSeleccionados.has(comercio.id);
    checkbox.className = 'h-4 w-4';
    checkbox.addEventListener('change', (e) => {
      if (e.target.checked) comerciosSeleccionados.add(comercio.id);
      else comerciosSeleccionados.delete(comercio.id);
      actualizarContadorComercios();
    });

    const nombre = document.createElement('span');
    nombre.className = 'text-sm text-gray-800';
    nombre.textContent = comercio.nombre;

    left.appendChild(checkbox);
    left.appendChild(nombre);
    label.appendChild(left);

    listaComerciosModal.appendChild(label);
  });

  actualizarContadorComercios();
}

async function cargarComerciosModal() {
  if (!listaComerciosModal) return;
  // Supabase da máximo 1000 por consulta: se pide por páginas
  const todos = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase
      .from('Comercios')
      .select('id, nombre')
      .order('nombre')
      .range(desde, desde + 999);
    if (error) {
      console.error('Error cargando comercios:', error);
      mostrarErrorCrear('No se pudieron cargar los comercios');
      return;
    }
    todos.push(...(data || []));
    if (!data || data.length < 1000) break;
  }

  comerciosModal = todos;
  renderizarListaComercios(inputBuscarComercio?.value || '');
}

function validarFormularioCrear() {
  const nombre = (inputNombre?.value || '').trim();
  const email = (inputEmail?.value || '').trim();
  const password = inputPassword?.value || '';

  if (!nombre) return 'El nombre es obligatorio';
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return 'Email inválido';
  if (password.length < 6) return 'La contraseña debe tener al menos 6 caracteres';
  return '';
}

async function crearUsuario() {
  const errorValidacion = validarFormularioCrear();
  if (errorValidacion) {
    mostrarErrorCrear(errorValidacion);
    return;
  }
  mostrarErrorCrear('');

  if (!btnConfirmarCrear) return;
  const textoOriginal = btnConfirmarCrear.textContent;
  btnConfirmarCrear.disabled = true;
  btnConfirmarCrear.textContent = 'Creando...';

  const payload = {
    nombre: (inputNombre?.value || '').trim(),
    email: (inputEmail?.value || '').trim(),
    password: inputPassword?.value || '',
    comercios: Array.from(comerciosSeleccionados),
    force_password_change: checkForcePassword?.checked || false
  };

  const { data, error } = await supabase.functions.invoke('crear_usuario_comercio', {
    body: payload
  });

  btnConfirmarCrear.disabled = false;
  btnConfirmarCrear.textContent = textoOriginal;

  if (error) {
    console.error('Error creando usuario:', error);
    mostrarErrorCrear(error.message || 'No se pudo crear el usuario');
    return;
  }

  if (data?.ok) {
    toggleModalCrear(false);
    alert('Usuario creado');
    await cargarUsuarios();
    return;
  }

  mostrarErrorCrear(data?.message || 'No se pudo crear el usuario');
}

async function cargarMunicipios() {
  if (!filtroMunicipio) return;
  const { data, error } = await supabase
    .from('Municipios')
    .select('id, nombre')
    .order('nombre');

  if (error) {
    console.error('Error cargando municipios:', error);
    return;
  }

  data.forEach(municipio => {
    const opcion = document.createElement('option');
    opcion.value = municipio.nombre;
    opcion.textContent = municipio.nombre;
    filtroMunicipio.appendChild(opcion);
  });
}

async function cargarUsuarios() {
  const { data, error } = await supabase
    .from('usuarios')
    .select(`
      id,
      nombre,
      apellido,
      rol_app,
      email,
      imagen,
      creado_en,
      Municipios:Municipios(nombre),
      UsuarioComercios:UsuarioComercios(
        rol,
        Comercios:Comercios!fk_usuario_comercio_comercio(nombre)
      )
    `);

  if (error) {
    console.error('Error cargando usuarios:', error);
    mostrarError('Error cargando usuarios');
    return;
  }

  usuariosOriginales = (data || []).map(usuario => ({
    id: usuario.id,
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    rol_app: usuario.rol_app,
    email: usuario.email,
    imagen: usuario.imagen,
    creado_en: usuario.creado_en,
    municipio: usuario.Municipios?.nombre || '—',
    comercios: usuario.UsuarioComercios?.map(uc => ({
      rol: uc.rol,
      nombre: uc.Comercios?.nombre
    })) || []
  }));

  renderizarUsuarios(usuariosOriginales);
}

async function init() {
  // Los botones funcionan desde el principio; los datos llegan después
  enlazarBotones();
  inicializarFiltros();
  await cargarMunicipios();
  try {
    const { data } = await supabase.from('solicitudes_borrar_cuenta').select('usuario_id, motivo, creado').eq('estado', 'pendiente');
    pidenBorrar = new Map((data || []).map((x) => [x.usuario_id, x]));
  } catch { /* la tabla puede no existir todavía */ }
  const filtroUrl = new URLSearchParams(location.search).get('filtro');
  if (filtroUrl === 'borrar' && filtroTipo) {
    if (![...filtroTipo.options].some((o) => o.value === 'borrar')) filtroTipo.add(new Option('', 'borrar'));
    filtroTipo.value = 'borrar';
  }
  await cargarUsuarios();
  if (filtroTipo?.value) aplicarFiltros();
  await cargarComerciosModal();
}

function enlazarBotones() {
  if (btnNuevoUsuario) btnNuevoUsuario.addEventListener('click', () => toggleModalCrear(true));
  [btnCerrarModal, btnCancelarCrear].forEach(btn => {
    if (btn) btn.addEventListener('click', () => toggleModalCrear(false));
  });
  if (inputBuscarComercio) {
    inputBuscarComercio.addEventListener('input', (e) => renderizarListaComercios(e.target.value || ''));
  }
  if (btnConfirmarCrear) btnConfirmarCrear.addEventListener('click', crearUsuario);
  if (btnTogglePassword && inputPassword) {
    btnTogglePassword.addEventListener('click', () => {
      const isHidden = inputPassword.type === 'password';
      inputPassword.type = isHidden ? 'text' : 'password';
      btnTogglePassword.innerHTML = isHidden
        ? '<i class="fa-regular fa-eye-slash" aria-hidden="true"></i>'
        : '<i class="fa-regular fa-eye" aria-hidden="true"></i>';
    });
  }
}

init();
