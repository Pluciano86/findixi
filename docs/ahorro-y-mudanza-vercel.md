# Ahorro de costos y mudanza a Vercel

Findixi corre hoy en Netlify (test, comercio y administ) y se publicará en Vercel. Lo de abajo
está hecho para que el ahorro siga funcionando en los dos servidores.

## Ya hecho (10 dic 2026)

- **Fotos en dos tamaños.** Las fotos propias (Discover) se guardan grandes (1280 px) y chiquitas
  (480 px, carpeta `/t/`). Los listados y tarjetas usan la chiquita: no hay que pagar por achicarlas
  en ningún servidor. `fotoPequena()` en `public/js/carruselUtil.js` escoge sola.
- **Fotos de Supabase y Wikimedia:** se achican con el servicio del servidor donde esté la página
  (`/.netlify/images` en Netlify, `/_vercel/image` en Vercel). La configuración está en
  `public/netlify.toml` y `public/vercel.json` (los anchos permitidos tienen que ser los mismos que
  `ANCHOS_VERCEL` en `carruselUtil.js`).
- **Caché del navegador** para fotos (30 días), imágenes (7 días) y JS/CSS (revalida con ETag: si no cambió, el servidor contesta 304 casi sin bytes; así nadie se queda con código viejo después de publicar): en
  `public/netlify.toml` y `public/vercel.json`. El `netlify.toml` de la raíz no lo usa ningún sitio.
- **Datos del usuario una sola vez por página** (`public/shared/perfilUsuario.js`).
- **Fotos de Google apagadas** (`ACTIVO = false` en `public/js/fotoGoogle.js`) y la ubicación de
  eventos usa OpenStreetMap en vez de Google Places (`eventos-ubicar-lugares`).
- **Tareas automáticas solo en el sitio principal** (`_shared/sitio-principal.js`): comercio y
  administ ya no repiten el trabajo.
- **comercio y administ solo se publican cuando cambia algo suyo** (`ignore` en sus `netlify.toml`).
- **Supabase:** Costa Fest pasó a la organización gratis "EnPe Erre Archivo" y se pausó.

## Al mudarse a Vercel

1. Plan Pro de Vercel (Hobby es solo para uso personal, no comercial).
2. Tareas automáticas → GitHub Actions (`.github/workflows/tareas-automaticas.yml`):
   añadir secretos (`OPENAI_API_KEY`, `META_IG_TOKEN`, `META_IG_USER_ID`, `RESEND_API_KEY`,
   `AVISOS_FROM`, `SHOPIFY_SYNC_STORE_URL`), quitar `export const config = { schedule }` de las
   funciones y activar las líneas `schedule:` del workflow.
3. Funciones (`netlify/functions`) → pasarlas al formato de Vercel (`/api`).
4. Las fotos de Discover están guardadas en la base de datos con `https://test.findixi.com/img/...`.
   Cambiar a la dirección nueva con un solo UPDATE (están marcadas con
   `fuente = 'Discover Puerto Rico'` en `imagenesPlayas`/`imagenesLugares` e
   `imagen_fuente = 'Discover Puerto Rico'` en `playas`/`LugaresTuristicos`).
5. En `carruselUtil.js`, `servidor()` decide Netlify o Vercel por el nombre del dominio: revisar.
6. comercio y administ en Vercel: "Ignored Build Step" para que solo se publiquen cuando cambie su carpeta.

## Pendiente (siguiente fase)

- Fotos que suben los comercios a Supabase: guardar también la versión chiquita al subirla, para
  no depender del servicio de achicar fotos de ningún servidor.
- Listado de playas: pedir solo las columnas que usa la tarjeta (hoy pide todas).
