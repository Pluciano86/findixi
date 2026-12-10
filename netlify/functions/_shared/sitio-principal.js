// Las tareas automáticas (las que corren solas cada hora o cada día) solo deben correr
// en el sitio principal de Findixi. comercio.findixi.com y administ.findixi.com usan
// el mismo código y las estaban corriendo también: 3 veces el trabajo y el gasto.
// Si no se puede saber en qué sitio está (por ejemplo, fuera de Netlify), corre normal.
export function esSitioPrincipal(context) {
  const nombre = String(context?.site?.name || process.env.SITE_NAME || '');
  const url = String(context?.site?.url || process.env.URL || '');
  if (!nombre && !url) return true;
  return nombre === 'test-findixi' || /\/\/test\.findixi\.com/i.test(url);
}

export const saltado = () => new Response(JSON.stringify({ ok: true, saltado: 'no es el sitio principal' }), {
  status: 200, headers: { 'Content-Type': 'application/json' },
});
