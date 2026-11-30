// Asistente de IA del admin: botón flotante + panel de chat.
// El asistente consulta y PREPARA cambios; nada se aplica hasta que el admin toca "Aprobar".
// Al aprobar, los cambios se hacen aquí, con la sesión del admin (respeta los permisos de la base de datos).
import { supabase } from '../shared/supabaseClient.js';

if (!window.__asistenteAdmin) {
  window.__asistenteAdmin = true;

  const CAMPOS = new Set(['nombre', 'nombreSucursal', 'telefono', 'whatsapp', 'descripcion', 'direccion', 'facebook', 'instagram', 'tiktok', 'webpage',
    'activo', 'estado_listing', 'habilitado_por_admin', 'permite_perfil', 'aparece_en_cercanos', 'permite_menu', 'permite_especiales', 'permite_ordenes']);
  // Otras secciones: tabla y campos que se pueden cambiar (misma lista que el servidor; se revisa otra vez aquí).
  const SECCIONES = {
    banner: ['banners', ['activo', 'titulo', 'descripcion', 'fechaInicio', 'fechaFin', 'urlExterna']],
    evento: ['eventos', ['activo', 'nombre', 'descripcion', 'costo', 'gratis', 'enlaceboletos']],
    lugar: ['LugaresTuristicos', ['activo', 'visible_publico', 'cerradoTemporalmente', 'nombre', 'descripcion', 'telefono', 'web', 'facebook', 'instagram', 'gratis']],
    playa: ['playas', ['activo', 'experience_engine_enabled', 'nombre', 'descripcion', 'consejo_local']],
    categoria: ['Categorias', ['activa']],
    plan: ['planes', ['activo', 'disponibilidad']],
  };
  const hora = (v) => v === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const fecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const endpoint = () => {
    const base = String(window.FINDIXI_FUNCTIONS_BASE_URL || '').trim().replace(/\/+$/, '');
    if (base) return `${base}/.netlify/functions/admin-asistente`;
    if (['localhost', '127.0.0.1'].includes(location.hostname)) return 'http://localhost:8888/.netlify/functions/admin-asistente';
    return 'https://test.findixi.com/.netlify/functions/admin-asistente';
  };
  const registroActual = () => {
    const id = Number(new URLSearchParams(location.search).get('id'));
    const m = location.pathname.match(/\/(lugar|playa|evento)(\.html)?$/i);
    return m && id > 0 ? { tipo: m[1].toLowerCase(), id } : null;
  };
  const comercioActual = () => {
    const id = Number(new URLSearchParams(location.search).get('id'));
    return /comercio\.html|editarComercio/i.test(location.pathname) && id > 0 ? id : null;
  };

  // ---------- estilos y estructura ----------
  const css = `
  #asiBtn{position:fixed;right:16px;bottom:96px;z-index:60;width:56px;height:56px;border-radius:999px;border:0;background:#023047;color:#fff;box-shadow:0 6px 20px rgba(2,48,71,.35);cursor:pointer;font-size:24px}
  #asiPanel{position:fixed;right:16px;bottom:16px;z-index:61;width:min(420px,calc(100vw - 24px));height:min(640px,calc(100vh - 32px));background:#f4f7f9;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden;font-family:Kanit,system-ui,sans-serif}
  #asiPanel.abierto{display:flex}
  #asiPanel header{background:#023047;color:#fff;padding:12px 14px;display:flex;align-items:center;justify-content:space-between}
  #asiPanel header b{font-weight:600;font-size:16px} #asiPanel header small{display:block;opacity:.7;font-size:11px}
  #asiPanel header button{background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer}
  #asiMsgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
  .asi-m{max-width:88%;padding:8px 11px;border-radius:14px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}
  .asi-u{align-self:flex-end;background:#3ea6c4;color:#fff;border-bottom-right-radius:4px}
  .asi-a{align-self:flex-start;background:#fff;color:#1f2937;border:1px solid #e2e8f0;border-bottom-left-radius:4px}
  .asi-est{align-self:flex-start;font-size:12px;color:#64748b;padding:0 4px}
  .asi-fotos{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px} .asi-fotos img{width:56px;height:56px;object-fit:cover;border-radius:8px}
  .asi-card{align-self:stretch;background:#fff;border:1px solid #fbd38d;border-radius:14px;padding:10px 12px;font-size:13px}
  .asi-card h4{margin:0 0 6px;font-size:14px;color:#023047;font-weight:600}
  .asi-card table{width:100%;border-collapse:collapse;margin:6px 0} .asi-card td{padding:3px 4px;border-top:1px solid #f1f5f9;vertical-align:top}
  .asi-card td:first-child{color:#64748b;white-space:nowrap} .asi-antes{color:#94a3b8;text-decoration:line-through} .asi-despues{color:#166534;font-weight:500}
  .asi-card .com{color:#475569;font-size:12px}
  .asi-acc{display:flex;gap:8px;margin-top:6px}
  .asi-acc button{border:0;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer}
  .asi-ok{background:#fb8500;color:#fff} .asi-no{background:#e2e8f0;color:#334155} .asi-acc button:disabled{opacity:.5;cursor:default}
  .asi-res{margin-top:6px;font-size:12px} .asi-res.bien{color:#166534} .asi-res.mal{color:#b91c1c}
  #asiForm{border-top:1px solid #e2e8f0;background:#fff;padding:8px}
  #asiPrev{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px} #asiPrev span{position:relative} #asiPrev img{width:48px;height:48px;object-fit:cover;border-radius:8px;border:1px solid #e2e8f0}
  #asiPrev button{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:999px;border:0;background:#334155;color:#fff;font-size:11px;line-height:18px;cursor:pointer}
  #asiFila{display:flex;gap:6px;align-items:flex-end}
  #asiTexto{flex:1;resize:none;border:1px solid #e2e8f0;border-radius:12px;padding:8px 10px;font:inherit;font-size:14px;max-height:120px;outline:none}
  #asiTexto:focus{border-color:#3ea6c4}
  .asi-ic{width:38px;height:38px;border-radius:999px;border:0;cursor:pointer;font-size:18px;flex-shrink:0}
  #asiFoto{background:#eef3f6;color:#023047} #asiEnviar{background:#fb8500;color:#fff}
  .asi-sug{display:flex;flex-wrap:wrap;gap:6px} .asi-sug button{border:1px solid #d7edf3;background:#f4f9fb;color:#1e6f86;border-radius:999px;padding:5px 10px;font-size:12px;cursor:pointer}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.id = 'asiBtn'; btn.type = 'button'; btn.title = 'Asistente'; btn.textContent = '✦';
  const panel = document.createElement('div');
  panel.id = 'asiPanel';
  panel.innerHTML = `
    <header><div><b>Asistente Findixi</b><small>Prepara cambios; tú los apruebas</small></div><button type="button" id="asiCerrar" aria-label="Cerrar">×</button></header>
    <div id="asiMsgs"></div>
    <form id="asiForm">
      <div id="asiPrev"></div>
      <div id="asiFila">
        <button type="button" class="asi-ic" id="asiFoto" title="Adjuntar foto">📷</button>
        <input type="file" id="asiArchivo" accept="image/*" multiple hidden>
        <textarea id="asiTexto" rows="1" placeholder="Escribe o pega una foto…"></textarea>
        <button type="submit" class="asi-ic" id="asiEnviar" title="Enviar">➤</button>
      </div>
    </form>`;
  document.body.append(btn, panel);
  const $ = (id) => document.getElementById(id);

  const historial = [];
  let fotos = [];
  let ocupado = false;

  const abrir = () => { panel.classList.add('abierto'); btn.style.display = 'none'; $('asiTexto').focus(); if (!$('asiMsgs').children.length) bienvenida(); };
  const cerrar = () => { panel.classList.remove('abierto'); btn.style.display = ''; };
  btn.onclick = abrir; $('asiCerrar').onclick = cerrar;

  function burbuja(clase, texto, imgs = []) {
    const d = document.createElement('div');
    d.className = `asi-m ${clase}`;
    d.textContent = texto;
    if (imgs.length) { const f = document.createElement('div'); f.className = 'asi-fotos'; imgs.forEach((src) => { const i = new Image(); i.src = src; f.appendChild(i); }); d.appendChild(f); }
    $('asiMsgs').appendChild(d); $('asiMsgs').scrollTop = $('asiMsgs').scrollHeight;
    return d;
  }
  function bienvenida() {
    const id = comercioActual();
    burbuja('asi-a', `¡Hola! Puedo revisar y preparar cambios en comercios (datos, horarios, feriados, permisos, plan) y en banners, eventos, lugares, playas, categorías y paquetes (apagar, encender, editar). Nada se cambia hasta que tú lo apruebes.\nTambién puedo leer fotos de horarios o letreros.`);
    const s = document.createElement('div'); s.className = 'asi-sug';
    const ideas = id
      ? ['¿Qué le falta a este comercio?', 'Ciérralo el 25 de diciembre por Navidad', 'Habilítalo y enciende el menú']
      : ['¿Qué necesita atención hoy?', 'Apaga los banners vencidos', '¿Qué eventos hay esta semana?'];
    ideas.forEach((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { $('asiTexto').value = t; enviar(); }; s.appendChild(b); });
    $('asiMsgs').appendChild(s);
  }

  // ---------- fotos ----------
  async function reducir(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82);
    } finally { URL.revokeObjectURL(url); }
  }
  async function agregarFotos(files) {
    for (const f of files) {
      if (!f.type.startsWith('image/') || fotos.length >= 4) continue;
      try { fotos.push(await reducir(f)); } catch { /* imagen ilegible */ }
    }
    pintarFotos();
  }
  function pintarFotos() {
    $('asiPrev').innerHTML = fotos.map((src, i) => `<span><img src="${src}"><button type="button" data-q="${i}">×</button></span>`).join('');
  }
  $('asiPrev').onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) { fotos.splice(Number(b.dataset.q), 1); pintarFotos(); } };
  $('asiFoto').onclick = () => $('asiArchivo').click();
  $('asiArchivo').onchange = (e) => { agregarFotos([...e.target.files]); e.target.value = ''; };
  $('asiTexto').addEventListener('paste', (e) => {
    const imgs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (imgs.length) { e.preventDefault(); agregarFotos(imgs); }
  });
  panel.addEventListener('dragover', (e) => e.preventDefault());
  panel.addEventListener('drop', (e) => { e.preventDefault(); agregarFotos([...(e.dataTransfer?.files || [])]); });
  $('asiTexto').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
  $('asiTexto').addEventListener('input', () => { const t = $('asiTexto'); t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px'; });
  $('asiForm').onsubmit = (e) => { e.preventDefault(); enviar(); };

  // ---------- conversación ----------
  async function enviar() {
    if (ocupado) return;
    const texto = $('asiTexto').value.trim();
    if (!texto && !fotos.length) return;
    const imgs = fotos; fotos = []; pintarFotos();
    $('asiTexto').value = ''; $('asiTexto').style.height = 'auto';
    burbuja('asi-u', texto || '(foto)', imgs);
    const id = comercioActual();
    const otro = registroActual();
    const ctx = id ? `(Contexto: estoy viendo el comercio ID ${id}.)\n` : otro ? `(Contexto: estoy viendo ${otro.tipo} ID ${otro.id}.)\n` : '';
    const mensaje = ctx + (texto || 'Lee la(s) foto(s).');
    ocupado = true; $('asiEnviar').disabled = true;
    const estado = document.createElement('div'); estado.className = 'asi-est'; estado.textContent = 'Pensando…'; $('asiMsgs').appendChild(estado);
    let resp = null, acumulado = '';
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw new Error('Inicia sesión de nuevo.');
      const r = await fetch(endpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ mensaje, imagenes: imgs, historial }) });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `Error ${r.status}`); }
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      let fin = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) !== -1) {
          const raw = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = (raw.match(/^event: (.+)$/m) || [])[1]; const dt = (raw.match(/^data: (.+)$/m) || [])[1];
          if (!ev || !dt) continue;
          const val = JSON.parse(dt);
          if (ev === 'status') estado.textContent = val;
          if (ev === 'text') { acumulado += val; if (!resp) resp = burbuja('asi-a', ''); resp.textContent = acumulado; $('asiMsgs').scrollTop = $('asiMsgs').scrollHeight; }
          if (ev === 'done') fin = val;
          if (ev === 'error') throw new Error(val.error);
        }
      }
      estado.remove();
      if (fin) {
        if (!resp && fin.texto) burbuja('asi-a', fin.texto);
        historial.push({ rol: 'user', texto: mensaje.slice(0, 2000) }, { rol: 'assistant', texto: (fin.texto || '').slice(0, 2000) });
        while (historial.length > 8) historial.shift();
        (fin.propuestas || []).forEach((p) => tarjeta(p, texto));
      }
    } catch (e) {
      estado.remove();
      burbuja('asi-a', `⚠️ ${e.message || e}`);
    } finally {
      ocupado = false; $('asiEnviar').disabled = false;
    }
  }

  // ---------- propuestas ----------
  function tarjeta(p, pedido) {
    const d = document.createElement('div'); d.className = 'asi-card';
    const coms = p.comercios || [];
    const lista = coms.slice(0, 5).map((c) => `${esc(c.nombre)} (ID ${c.id})`).join(', ') + (coms.length > 5 ? ` y ${coms.length - 5} más` : '');
    d.innerHTML = `<h4>${esc(p.titulo)}</h4><div class="com">${lista}</div>
      <table>${(p.filas || []).map((f) => `<tr><td>${esc(f.campo)}</td><td><span class="asi-antes">${esc(f.antes ?? 'vacío')}</span> → <span class="asi-despues">${esc(f.despues ?? 'vacío')}</span></td></tr>`).join('')}</table>
      <div class="asi-acc"><button type="button" class="asi-ok">Aprobar</button><button type="button" class="asi-no">Descartar</button></div><div class="asi-res"></div>`;
    const [ok, no] = d.querySelectorAll('button'); const res = d.querySelector('.asi-res');
    ok.onclick = async () => {
      ok.disabled = no.disabled = true; res.textContent = 'Aplicando…'; res.className = 'asi-res';
      const r = await aplicar(p);
      await registrar(pedido, p, r.ok ? 'aplicada' : 'error', r.detalle);
      res.className = `asi-res ${r.ok ? 'bien' : 'mal'}`;
      res.innerHTML = r.ok ? `✓ Aplicado. <a href="javascript:location.reload()">Recargar para verlo</a>` : `No se pudo: ${esc(r.detalle)}`;
      if (!r.ok) ok.disabled = no.disabled = false;
    };
    no.onclick = async () => { ok.disabled = no.disabled = true; res.textContent = 'Descartado.'; await registrar(pedido, p, 'descartada'); };
    $('asiMsgs').appendChild(d); $('asiMsgs').scrollTop = $('asiMsgs').scrollHeight;
  }

  async function registrar(pedido, p, estado, detalle = null) {
    try { await supabase.from('admin_asistente_log').insert({ pedido: String(pedido || '').slice(0, 2000), propuesta: p, estado, detalle }); } catch { /* el registro no debe frenar */ }
  }

  // Ejecuta solo operaciones conocidas y revisadas otra vez aquí (no se confía en lo que diga el modelo).
  async function aplicar(p) {
    const ahora = new Date().toISOString();
    let hechos = 0;
    try {
      for (const o of p.ops || []) {
        if (o.op === 'update_comercio') {
          const valores = Object.fromEntries(Object.entries(o.valores || {}).filter(([k]) => CAMPOS.has(k)));
          if (!Object.keys(valores).length) throw new Error('nada que cambiar');
          const { error } = await supabase.from('Comercios').update(valores).eq('id', Number(o.id));
          if (error) throw error;
        } else if (o.op === 'upsert_horario') {
          const filas = (o.filas || []).filter((f) => Number(f.idComercio) === Number(o.id) && f.diaSemana >= 0 && f.diaSemana <= 6 && hora(f.apertura) && hora(f.cierre))
            .map((f) => ({ idComercio: Number(o.id), diaSemana: f.diaSemana, apertura: f.cerrado ? null : f.apertura, cierre: f.cerrado ? null : f.cierre, cerrado: !!f.cerrado }));
          if (!filas.length) throw new Error('horario inválido');
          const { error } = await supabase.from('Horarios').upsert(filas, { onConflict: 'idComercio,diaSemana' });
          if (error) throw error;
        } else if (o.op === 'especial_set') {
          if (!fecha(o.fecha) || (!o.cerrado && (!hora(o.apertura) || !hora(o.cierre) || !o.apertura || !o.cierre))) throw new Error('fecha u horas inválidas');
          const id = Number(o.comercio_id);
          const { error: e1 } = await supabase.from('comercio_horario_especial').update({ activo: false, actualizado: ahora }).eq('comercio_id', id).eq('fecha', o.fecha).eq('activo', true);
          if (e1) throw e1;
          const { error } = await supabase.from('comercio_horario_especial').insert({ comercio_id: id, fecha: o.fecha, cerrado: !!o.cerrado, apertura: o.cerrado ? null : o.apertura, cierre: o.cerrado ? null : o.cierre, motivo: o.motivo ? String(o.motivo).slice(0, 80) : null, actualizado: ahora });
          if (error) throw error;
        } else if (o.op === 'especial_quitar') {
          if (!fecha(o.fecha)) throw new Error('fecha inválida');
          const { error } = await supabase.from('comercio_horario_especial').update({ activo: false, actualizado: ahora }).eq('comercio_id', Number(o.comercio_id)).eq('fecha', o.fecha).eq('activo', true);
          if (error) throw error;
        } else if (o.op === 'plan') {
          const { error } = await supabase.rpc('fn_admin_actualizar_plan_comercio', { p_id_comercio: Number(o.id), p_plan_id: Number(o.plan_id), p_plan_nivel: Number(o.nivel || 0), p_plan_nombre: String(o.nombre || '') });
          if (error) throw error;
        } else if (o.op === 'update_registros') {
          const sec = SECCIONES[o.tipo];
          if (!sec) throw new Error('sección no permitida');
          const [tabla, campos] = sec;
          const valores = Object.fromEntries(Object.entries(o.valores || {}).filter(([k]) => campos.includes(k)));
          const ids = [...new Set((o.ids || []).map(Number).filter((x) => Number.isFinite(x) && x > 0))];
          if (!Object.keys(valores).length || !ids.length || ids.length > 200) throw new Error('nada que cambiar');
          const { data: hechosIds, error } = await supabase.from(tabla).update(valores).in('id', ids).select('id');
          if (error) throw error;
          if ((hechosIds || []).length < ids.length) throw new Error(`solo se cambiaron ${(hechosIds || []).length} de ${ids.length} (revisa permisos)`);
        } else {
          throw new Error(`operación no permitida: ${o.op}`);
        }
        hechos += 1;
      }
      return { ok: true };
    } catch (e) {
      const t = String(e?.message || e);
      const amable = /pendiente de verificacion/i.test(t) ? 'propiedad pendiente de verificación' : /cambios bloqueados/i.test(t) ? 'ese cambio requiere aprobación manual' : t;
      return { ok: false, detalle: `${amable}${hechos ? ` (se aplicaron ${hechos} de ${(p.ops || []).length})` : ''}` };
    }
  }
}
