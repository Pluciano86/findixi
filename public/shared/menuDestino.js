// Un solo lugar que decide a dónde lleva "Ver menú" de un comercio, para que en toda la página sea igual:
// - Si el comercio escogió "Abrir su web" (comercio_menu_web.modo = 'web'), va a su web con la barra de Findixi.
// - Si no, al menú de Findixi.
export function urlMenuComercio(id, modo = null, base = '/') {
  const b = base.endsWith('/') ? base : `${base}/`;
  return modo === 'web'
    ? `${b}webComercio.html?id=${encodeURIComponent(id)}`
    : `${b}menu/menuComercio.html?idComercio=${encodeURIComponent(id)}&modo=pickup&source=app`;
}
