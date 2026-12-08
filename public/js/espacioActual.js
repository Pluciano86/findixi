// perfilComercio.html?id=X&espacio=Y abre el perfil de un espacio dentro del negocio
// (una barra o terraza con su propio nombre). Los demás módulos del perfil preguntan aquí.
import { supabase } from '../shared/supabaseClient.js';

const params = new URLSearchParams(window.location.search);
const idEspacio = Number(params.get('espacio')) || null;

export const espacioActual = (async () => {
  if (!idEspacio) return null;
  try {
    const { data: e } = await supabase.from('comercio_espacios').select('*').eq('id', idEspacio).eq('activo', true).maybeSingle();
    if (!e || String(e.idComercio) !== String(params.get('id'))) return null;
    let horarios = null;
    if (e.horario_propio) {
      const { data } = await supabase.from('horarios_extra').select('diaSemana, apertura, cierre, cerrado')
        .eq('espacio_id', e.id).eq('tipo', 'espacio').order('diaSemana');
      horarios = data || [];
    }
    return { ...e, horarios };
  } catch {
    return null;
  }
})();
