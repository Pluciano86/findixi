// Datos básicos del usuario logeado, pedidos UNA sola vez por página.
// Antes cada parte de la página (footer, banners, saludo del guía) pedía lo suyo por separado:
// 3–4 consultas iguales a Supabase en cada visita. Ahora todas comparten esta.
import { supabase } from './supabaseClient.js';

const CAMPOS = 'nombre, imagen, municipio';
const cache = new Map(); // userId → Promise<{ data, error }>

export function perfilUsuario(userId) {
  if (!userId) return Promise.resolve({ data: null, error: null });
  if (!cache.has(userId)) {
    const p = supabase.from('usuarios').select(CAMPOS).eq('id', userId).maybeSingle()
      .then((r) => { if (r.error) cache.delete(userId); return r; });
    cache.set(userId, p);
  }
  return cache.get(userId);
}

// Para cuando el usuario cambia su nombre, foto o pueblo en esta misma página.
export function olvidarPerfilUsuario(userId) {
  if (userId) cache.delete(userId); else cache.clear();
}
