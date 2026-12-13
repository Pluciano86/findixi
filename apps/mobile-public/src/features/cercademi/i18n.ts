// Textos de "Cerca de mí" (copiados de public/cercaDeMi.html, js/cercaDeMi.js y del
// diccionario "es" de public/js/i18n.js). Solo español por ahora.

const ES = {
  'cerca.placeholder': 'Busca un comercio o una playa',
  'cerca.filtros': 'Filtros',
  'cerca.categoria': 'Categoría',
  'cerca.categoriasTodas': 'Todas las categorías',
  'cerca.abierto': 'Abierto ahora',
  'cerca.favoritos': 'Mis Favoritos',
  'cerca.ajusteRadio': 'Ajusta el radio para ampliar o reducir el perímetro de búsqueda.',
  'cerca.radio': 'Radio (km):',
  'cerca.geoFallbackTitle': 'No pudimos usar tu ubicación exacta.',
  'cerca.geoFallbackBody': 'Selecciona un municipio para continuar o vuelve a intentar la geolocalización.',
  'cerca.geoFallbackMunicipioLabel': 'Municipio',
  'cerca.geoFallbackMunicipioPlaceholder': 'Selecciona un municipio...',
  'cerca.geoFallbackApplyMunicipio': 'Ver comercios en este municipio',
  'cerca.geoFallbackRetry': 'Usar mi ubicación otra vez',
  'cerca.geoFallbackRetrying': 'Reintentando obtener tu ubicación...',
  'cerca.geoFallbackPermissionDenied': 'No tenemos permiso de ubicación. Puedes elegir un municipio manualmente.',
  'cerca.geoFallbackTimeout': 'Tardamos demasiado en detectar tu ubicación. Intenta de nuevo o elige un municipio.',
  'cerca.geoFallbackPositionUnavailable': 'No pudimos determinar tu ubicación. Puedes continuar con un municipio.',
  'cerca.geoFallbackUnknownError': 'No pudimos usar tu ubicación en este momento. Elige un municipio para continuar.',
  'cerca.geoFallbackMunicipiosError': 'No pudimos cargar la lista de municipios.',
  'cerca.geoFallbackSelectMunicipioRequired': 'Selecciona un municipio para continuar.',
  'cerca.geoFallbackMunicipioNoCoords': 'Este municipio no tiene coordenadas disponibles.',
  'cerca.geoFallbackLoadedMunicipio': 'Mostrando comercios cerca de {municipio}.',
  'cerca.rutaTitulo': 'Elegir navegación',
  'cerca.rutaBody': '¿Con qué app deseas abrir la ruta?',
  'cerca.rutaGoogle': 'Google Maps',
  'cerca.rutaWaze': 'Waze',
  'cerca.cancelar': 'Cancelar',
  'auth.favoriteCommerce':
    '✋🏼 Los favoritos son pal Corillo de Findixi. Debes iniciar sesión para agregar este lugar a tus favoritos, Crea tu cuenta ahora pa’ que no pierdas tus favoritos cada vez que cierres la app.',
  'auth.login': 'Iniciar sesión',
  'auth.cerrar': 'Cerrar',
  'popup.favs.titulo': 'Aún no tienes favoritos 😌',
  'popup.favs.msg': 'Guarda tus lugares favoritos tocando el ❤️ en cualquier tarjeta.',
  'common.aceptar': 'Aceptar',
} as const;

export type CercaI18nKey = keyof typeof ES;

export function tCerca(key: CercaI18nKey, vars?: Record<string, string | number>): string {
  let text: string = ES[key] ?? key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (_m, name: string) => (vars[name] != null ? String(vars[name]) : `{${name}}`));
  }
  return text;
}
