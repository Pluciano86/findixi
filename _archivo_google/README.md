# Archivo: scripts y datos viejos de Google (no usar)

Retirados el 9 de diciembre de 2026 por la auditoría de fuentes de datos.

Estos scripts bajaban y guardaban contenido de Google Places (nombres, teléfonos, horarios,
coordenadas y fotos). Las reglas de Google Maps Platform solo permiten guardar el `place_id`,
así que **no se deben volver a correr**.

Aquí también quedan archivos de datos que salieron de Google (CSV/JSON). No se usan en la app.
Se pueden borrar del todo cuando Peter lo apruebe.

Lo que sigue usando Google en vivo, sin guardar contenido (permitido):
- `netlify/functions/foto-google.mts` (foto en vivo con crédito; necesita la cuenta de Google al día)
- `netlify/functions/reclamo-comercio.mts` y `netlify/functions/otpShared.js` (teléfono en vivo para el código de verificación)
