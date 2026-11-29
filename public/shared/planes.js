export * from './pkg/rules/planes.js';
import { resolverPlanComercio as resolverPlanBase } from './pkg/rules/planes.js';

// Piloto autorizado de menú público (temporal, hasta reorganizar los paquetes de cada comercio).
// Bahías (7), Grupo Sazón: Sazón Monte Plaza (9), Sazón Taquería (29), Okui Sushi Bar (1).
// Nunca da propiedad, acceso de admin ni órdenes.
const PILOTO_MENU_IDS = new Set([7, 9, 29, 1]);

export function resolverPlanComercio(comercio = {}) {
  const plan = resolverPlanBase(comercio);
  const esPiloto = typeof window !== 'undefined'
    && window.location.hostname === 'test.findixi.com'
    && PILOTO_MENU_IDS.has(Number(comercio.id ?? comercio.idComercio ?? comercio.idcomercio));
  if (!esPiloto) return plan;
  return { ...plan, permite_perfil: true, permite_menu: true };
}
