# Motor FE v2 — "¿Pa' dónde vamos hoy?"

27 de noviembre de 2026. Motor nuevo. Desde esta versión `experience.html` usa este motor; la función anterior `experience-pilot.mts` sigue existiendo pero ya no se llama.

## Qué hace

- **Un solo motor con herramientas.** El modelo conversa y llama herramientas de Findixi cuando necesita datos: `buscar_playas` (con clima y oleaje de hoy), `buscar_lugares`, `buscar_eventos`, `buscar_comercios`, `detalle`, `clima` y `mostrar_tarjetas`. Puede llamar varias a la vez y hasta 5 pasos por turno.
- **Los datos salen de la base, no de la IA.** Las tarjetas las arma el servidor desde Supabase; el modelo solo escoge cuáles mostrar, y solo puede escoger resultados que de verdad salieron de una búsqueda.
- **Respuesta en vivo (streaming).** El texto aparece mientras se escribe; luego llegan las tarjetas.
- **Sin cuenta obligatoria.** Cualquiera puede usarlo sin límite de preguntas. Con cuenta, la experiencia se personaliza (preferencias guardadas) y la conversación sigue al iniciar sesión.
- **Playas:** se eliminan duplicados por nombre ("Balneario X" / "Playa X"), se ordenan por cercanía, clima favorable y mar tranquilo (si buscan bañarse o van con nenes) y se descartan si hay aviso marino.
- **Lugares:** solo los verificados editorialmente (`approvedPlace`); los campos no confirmados llegan como "sin confirmar".
- **Comercios:** búsqueda por texto, cocina, municipio, "cerca de" un resultado anterior (ej. comer cerca de una playa) y "abierto ahora" con horario regular.

## Archivos

| Archivo | Para qué |
|---|---|
| `netlify/functions/fe-chat.mts` | Endpoint `/.netlify/functions/fe-chat` (POST, responde en streaming) |
| `netlify/functions/_shared/fe/prompt.js` | **Personalidad y ejemplos de tono.** Aquí se editan las conversaciones modelo |
| `netlify/functions/_shared/fe/tools.js` | Herramientas y reglas de orden |
| `netlify/functions/_shared/fe/data.js` | Lectura de catálogos (con caché de 5 min) |
| `netlify/functions/_shared/fe/engine.js` | Bucle de conversación |
| `netlify/functions/_shared/fe/openai.js` | Cliente de OpenAI Responses (streaming, `store:false`) |
| `netlify/functions/_shared/fe/session.js` | Contexto firmado entre turnos (2 h) |
| `public/experience.html` (y copia `pa-vamos.html`), `public/js/paVamos.js`, `public/css/pa-vamos.css` | Pantalla de la guía (reemplaza la anterior; el viejo `js/experience.js` queda sin uso) |
| `tests/fe-v2.test.js` | 14 pruebas sin conexión (`npm run test:fe`) |

## Variables de entorno (Netlify)

| Variable | Obligatoria | Nota |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Sí | Ya existen |
| `OPENAI_API_KEY` (o `OPENAI_KEY`) | Sí | Ya existe |
| `OPENWEATHER_API_KEY` | Recomendada | Clima por playa |
| `FE_SESSION_SECRET` | Recomendada | 32+ caracteres al azar; si falta se deriva de la service key |
| `FE_MODEL` | No | Por defecto el mismo modelo del piloto (`gpt-5.4-mini-2026-03-17`) |
| `FE_REASONING_EFFORT` | No | `low` por defecto; `none` es más rápido, `medium` más cuidadoso |

## Cómo probar

1. `npm run test:fe`
2. Desplegar en el sitio TEST y abrir `https://test.findixi.com/experience.html` (o escribir en la tarjeta del inicio).
3. Probar sin cuenta y luego con cuenta (con preferencias guardadas).
4. Ver los registros de la función `fe-chat` en Netlify: cada turno anota qué herramientas usó.

## Pendiente

- Escribir 15–20 conversaciones modelo en `prompt.js` (sección `EXAMPLES`).
- Completar fichas de playas y lugares (ver plan).
- Conectar la tarjeta de inicio y la app móvil a este endpoint cuando se apruebe.
- Protección de costo: el límite por IP de Netlify (12 preguntas/min) evita abuso. Si el uso crece, añadir un tope diario de gasto en la cuenta de OpenAI.
