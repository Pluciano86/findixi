// Ejemplos que se escriben solos en la caja de Findixi (placeholder), para que la persona vea qué puede preguntar.
// Se detiene mientras la persona escribe o tiene la caja seleccionada.
export const EJEMPLOS_FE = [
  '¿Qué playa está tranquila hoy?',
  '¿Dónde como mofongo en Ponce?',
  '¿Qué eventos hay este fin de semana?',
  'Un charco pa’ bañarme cerca de Utuado',
  'Brunch abierto ahora cerca de mí',
  'Arma mi día por el Sur',
  'Algo gratis pa’ hacer con los nenes',
  '¿Dónde venden churrasco cerca de mí?',
  'Un coffee shop tranquilo pa’ trabajar',
  '¿Qué hay abierto ahora cerca de mí?',
  'Un sitio romántico pa’ cenar en San Juan',
];

export function rotarEjemplos(input, ejemplos = EJEMPLOS_FE, { prefijo = '' } = {}) {
  if (!input || !ejemplos.length) return;
  const lista = [...ejemplos].sort(() => Math.random() - 0.5);
  const original = input.placeholder;
  const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let i = 0, timer = null, activo = false;
  const pausado = () => document.activeElement === input || input.value.trim() !== '';
  const esperar = (ms, fn) => { timer = setTimeout(fn, ms); };

  function siguiente() {
    if (pausado()) { activo = false; input.placeholder = original; return; }
    const texto = lista[i++ % lista.length];
    if (reducido) { input.placeholder = prefijo + texto; return esperar(3500, siguiente); }
    let n = 0;
    const escribir = () => {
      if (pausado()) { activo = false; input.placeholder = original; return; }
      input.placeholder = prefijo + texto.slice(0, ++n);
      if (n < texto.length) esperar(45 + Math.random() * 40, escribir);
      else esperar(2200, borrar);
    };
    const borrar = () => {
      if (pausado()) { activo = false; input.placeholder = original; return; }
      input.placeholder = prefijo + texto.slice(0, --n);
      if (n > 0) esperar(22, borrar);
      else esperar(350, siguiente);
    };
    escribir();
  }
  const arrancar = () => { if (activo || pausado()) return; activo = true; clearTimeout(timer); siguiente(); };
  input.addEventListener('focus', () => { clearTimeout(timer); activo = false; input.placeholder = original; });
  input.addEventListener('blur', () => setTimeout(arrancar, 600));
  input.addEventListener('input', () => { if (!input.value) setTimeout(arrancar, 1500); });
  arrancar();
}
