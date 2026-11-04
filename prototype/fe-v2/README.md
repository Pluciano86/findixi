# FE V2 — laboratorio conversacional aislado

Prototipo local del 3 de noviembre de 2026, rama `prototype/fe-dialogue-v2`, derivada de `b0de0f5`. No modifica la función, interfaz ni configuración publicadas. No es una beta lista para usuarios reales: falta validar la comprensión y la redacción con OpenAI real y resolver la revisión de acceso a datos.

## Abrir y probar

Desde la raíz del repositorio:

```sh
node prototype/fe-v2/server.mjs
```

Abrir **http://127.0.0.1:4318** en el Mac. No requiere instalar paquetes, entrar a Findixi ni introducir claves. Solo escucha en loopback. No acepta un proveedor OpenAI; no hay interruptor web para habilitar consumo. Se puede conversar por texto o usar las cuatro preguntas de ejemplo. Las tarjetas se abren si interesan; las fuentes se despliegan aparte. Las fotos solo se cargarían al pedirlas y si existe una URL HTTPS en el registro: esta instantánea **no contiene fotos verificadas**, y no se inventan sustitutos.

```sh
node --test prototype/fe-v2/tests/*.test.mjs
node prototype/fe-v2/evaluate.mjs
node --test tests/*.test.js shared/projectionsCalculator.test.js
npm run qa:web-public
```

Las pruebas HTTP requieren permiso para escuchar en puertos temporales de loopback. No acceden a Internet. El evaluador CLI solo ejecuta fixtures y rechaza argumentos para habilitar un modo vivo.

## Qué cambia respecto al motor anterior

El motor publicado fuerza un mapa de categorías y controla el texto mediante plantillas. V2 conserva una salida estructurada, pero utiliza el modelo para decidir el próximo movimiento y escribir una respuesta breve con iniciativa. Las categorías internas solo ayudan a consultar; no se presentan como menú obligatorio. No se reutiliza el router ni la plantilla de recomendaciones anteriores.

```mermaid
flowchart LR
  U[Usuario] --> S[Sesión temporal del servidor]
  S --> P[Planificador: intención y cambios de estado]
  P --> Q[Lectura validada del catálogo]
  Q --> E[Hechos identificados y desconocidos]
  E --> W[Redacción conversacional y tarjetas opcionales]
  W --> V[Validación local y revisión de respaldo]
  V -->|Respaldo aceptado| R[Respuesta breve con fuentes]
  V -->|Fallo o falta de respaldo| F[Respuesta de límite sin inventar]
```

- `contracts.mjs`, `state.mjs`: estado efectivo de destino, fecha/hora PR, acompañantes, cifras explícitas, presupuesto/base, techo, exclusiones y preferencias. El historial acotado no sustituye ese estado. No se infiere cuántas hijas son ni sus edades. Detalles como «¿tiene techo?» no convierten la pregunta en un filtro. Un cambio de fecha o gusto no reinicia toda la salida.
- `engine.mjs`: planificar → leer → redactar → revisar, con tres generaciones como máximo por turno; una aclaración decisiva utiliza solo la planificación. Preserva referentes aunque no se muestren tarjetas. «Alguno» consulta todos los comercios anteriores pertinentes; «ese» ambiguo pregunta cuál, incluso si el planificador eligió arbitrariamente un ID. Revalida los registros antes de responder.
- `catalog.mjs`: consultas limitadas y hechos atómicos con ID, registro, campo, certeza, fuente y fecha de consulta. Nunca se mandan descripciones crudas al redactor. No confunde gratuidad inferida, media de menú, horario regular o nombre de museo con evidencia de precio, gasto total, apertura actual o techo.
- Eventos: un registro contiene varias **ocurrencias**, cada una con ID, fecha, sede y municipio. Se filtran las ocurrencias, conservando el evento si queda una válida. Las citas y tarjetas contienen solo las ocurrencias seleccionadas, sin mezclar la fecha de una sede con otra.
- `responses-provider.mjs`, `prompts.mjs`: contrato Responses con modelo fijado, función estricta `findixi_turn`, redactor y revisor estructurados, `store:false`, sin `previous_response_id`, conversaciones del proveedor ni SQL. El servidor vuelve a validar todo. Se reconoce que `store:false` no equivale a retención cero del proveedor.
- `fixture-provider.mjs`: director determinista **solo para demostrar el recorrido sin pagar**. Sus reglas y frases no son el motor de lenguaje propuesto. Que los fixtures pasen no demuestra que un modelo real comprenda, hable naturalmente ni revise correctamente.
- `server.mjs`: contexto en RAM, cookie opaca HttpOnly/SameSite, TTL de una hora, hasta 50 sesiones/20 turnos, comprobación de Host/Origin, sin aceptar estado del cliente, sin escrituras de historial. Un request ID evita duplicar una solicitud; otro turno paralelo recibe 409. Reiniciar solo limpia esa conversación local. No es autenticación para una beta pública.

## Datos utilizados y límites de integración

La demo utiliza **23 lugares de Ponce** elegibles de la instantánea pública ya existente del 31 de octubre, sin volver a consultar la base. Excluye Parque de Bombas por cierre registrado. Conserva IDs reales, etiquetas editoriales y fechas; el enlace es al registro Findixi, no una nueva verificación municipal independiente. La fuente primaria subyacente debe conservarse/mejorarse antes de la beta cuando no esté identificada en el catálogo.

Los **dos comercios y el único evento con tres ocurrencias son sintéticos**, siempre identificados como tales. No se afirma nada de un menú de Campioni o Bahías. Para probar un plato presente se usa «Pasta con vegetales» en un comercio ficticio; para mofongo se informa falta de confirmación. Disponibilidad actual siempre queda sin confirmar. Horarios, precios y menús de más de 30 días se rebajan a desconocidos; identidad editorial no prueba operación actual. No se utilizan scores recientes de experiencia ni se presupone su vigencia.

Solo se implementó la integración de lectura real para `LugaresTuristicos`, inyectando un cliente ya autorizado. Usa `select/eq/limit` con columnas permitidas; sin creación de clientes, claves, RPC, esquemas, grants ni escrituras. Se prueba con un doble de base. **No se habilitó ni ejecutó contra Supabase real.** La integración real de menús, comercios y eventos por ocurrencia queda detrás de esta misma interfaz y requiere revisar su contrato y acceso antes de conectarla. No se expusieron tablas. La auditoría comunicada de nueve tablas sin RLS/grants amplios es una revisión pendiente, no evidencia nuestra de explotación externa; bloquea una beta pública hasta revisarla por separado.

## Respaldo y fallos

El redactor devuelve mensaje, claims con citas y IDs de tarjetas. El servidor rechaza citas ajenas, IDs no consultados, tarjetas duplicadas, más de una pregunta y promociones de datos desconocidos a conocidos. Un segundo pedido al modelo comprueba implicación y cobertura de **todas** las afirmaciones, no solo presencia de citas. Si falta respaldo, falla la revisión o falla el catálogo/proveedor, no se muestra el borrador ni se cambia el contexto efectivo.

Este control reduce riesgo, **no garantiza comprensión perfecta ni ausencia de alucinaciones**. El revisor usa otra llamada al mismo modelo y puede compartir sus errores. Un esquema válido o una cita válida no prueba veracidad semántica. La puerta real exige revisión humana de cada conversación, pruebas adversariales y cero afirmaciones sin respaldo antes de publicar. Los fixtures prueban que un rechazo bloquea la salida; no miden la tasa de falsos positivos del modelo. La redacción natural solo podrá juzgarse con el proveedor real.

## Costos por conversación

Precios estándar verificados el 3 de noviembre: GPT-5.4 mini, **US$0.75 por millón de tokens de entrada y US$4.50 de salida**. Entrada cacheada US$0.075/millón, pero los ejemplos no suponen ahorro por cache ni Batch. Modelo propuesto: `gpt-5.4-mini-2026-03-17`; sin sustitución automática. Fuentes: [modelo y precios](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [function calling](https://developers.openai.com/api/docs/guides/function-calling), [salidas estructuradas y sus límites](https://developers.openai.com/api/docs/guides/structured-outputs).

`costs.mjs` suma uso reportado por etapa y el servidor lo acumula por conversación, incluyendo entrada, salida, cache y costo calculado. Es costo calculado de tokens, **no factura**. Se medirán también latencia real y rechazos; los milisegundos de la demo local no representan latencia OpenAI.

| Ejemplo supuesto | Entrada total | Salida total | USD / conversación | USD / 10,000 conversaciones |
|---|---:|---:|---:|---:|
| 4 turnos breves | 20,000 | 2,800 | 0.0276 | 276 |
| 8 turnos habituales | 64,000 | 8,800 | 0.0876 | 876 |
| 12 turnos exigentes | 192,000 | 21,600 | 0.2412 | 2,412 |

Son **escenarios**, no mediciones. Los tokens de las tres etapas ya están sumados: no multiplicar otra vez por tres. Incluyen la repetición acotada de contexto, pero no fotos al modelo (no se mandan), infraestructura, Supabase, impuestos, herramientas alojadas ni otras funciones. Los tamaños reales de prompts y evidencia pueden cambiar estos importes. Primero medir, luego optimizar sin quitar la revisión a ciegas.

## Prueba real propuesta — requiere aprobación nueva

No reutiliza los permisos ni el ledger V1. Se propone **un máximo adicional de US$2 para este prototipo**, tres conversaciones sintéticas de cinco turnos (15 turnos), hasta 45 generaciones de mini y 45 conteos, sin reintentos automáticos. Escenarios exactos en `evaluate.mjs`: familia/sin preferencia/eventos y comida/mofongo/plato presente; presupuesto/techo/exclusión/cambio de opinión; múltiples ocurrencias/fecha nueva/horario desconocido/cambio de destino. Primera pasada con OpenAI real + misma instantánea pública y datos ficticios, **sin consultar ni escribir la base real**. No equivaldrá a E2E Supabase.

`budgeted-request.mjs` queda preparado, pero no está conectado al servidor ni ejecutado contra OpenAI. Requiere autorización explícita, clave existente recibida temporalmente por entrada oculta y un ledger V2 separado. Nunca descubre claves, lee variables Netlify ni guarda secretos/prompts. `fileStore` bloquea otro proceso; un conteo o generación inciertos retienen su reserva y bloquean nuevos envíos, sin borrar histórico ni duplicar generación. La continuación de una incertidumbre requeriría reconciliación revisada, no reset.

Antes de cada generación reserva US$0.30 para la cota de entrada de 400,000 tokens mientras cuenta. El conteo confirmado se limita a 12,000 tokens; mayor entrada se detiene. Después reserva entrada contada + hasta 2,200 tokens de salida. Para ser prudentes, el ledger reserva el costo de entrada del conteo aunque **no afirmamos que ese endpoint se facture**. Con 45 conteos + 45 generaciones en los máximos permitidos, esa suma conservadora es **US$1.2555**, más reserva temporal de un conteo incierto de US$0.30; cabe bajo US$2. La reserva es techo, no cobro previsto. Según el escenario de 8 turnos, 15 turnos rondarían US$0.1643 en generaciones; hay que medirlo. Las reservas siempre se verifican antes del envío y los límites se prueban con transporte simulado.

El siguiente paso autorizado sería preparar el lanzador temporal para esta tanda con la clave existente por entrada oculta, conectar el transporte ya probado al evaluador de 15 turnos y revisarlos cualitativamente. **No pedir la clave por chat, no crear otra ni conservarla.** Pregunta mínima para Peter: «¿Autorizas una tanda nueva de 15 turnos sintéticos con OpenAI real, con máximo adicional de US$2, usando temporalmente la clave existente, sin desplegar ni acceder a la base real?»

Tras esa tanda: aprobar calidad/costo/latencia con evidencias. Luego, autorización separada y resolución de la revisión de acceso para integrar lecturas reales de comercios/menús/eventos, revalidar identidad/sesión, y solo después proponer TEST. No se fija fecha de lanzamiento sin superar esas puertas.

## Autorización recibida; entrada de clave pendiente

Peter aprobó esta tanda V2 de hasta 15 turnos, máximo adicional US$2, sin publicar ni usar la base real. Se comprobó únicamente la presencia de `OPENAI_KEY` y `OPENAI_API_KEY`: ambas ausentes. No se leyó ninguna otra fuente de credenciales ni se abrió un prompt de secretos desde el agente. La tanda no se ejecutó.

El lanzador nuevo es **`prototype/fe-v2/evaluate-private-key.command`** (no usar el lanzador V1 de `tools/fe`). Abrirlo manualmente en el Mac y pegar la clave existente cuando Terminal la pida de forma oculta. La pasa al hijo por un pipe privado, sin argumentos, variables nuevas de entorno, archivos o historial. No enviarla por chat ni en capturas. Los resultados sanitizados quedan en `prototype/fe-v2/runtime/result.json` y el ledger separado en `runtime/budget.json`. Una ejecución previa o incierta bloquea nuevas tandas; no se borra ni reinicia para repetir. El evaluador detiene los turnos restantes ante el primer fallo del motor. Tras finalizar hay que revisar los resultados y la calidad antes de concluir que pasó: los checks automáticos no sustituyen esa revisión.

## Diagnóstico local de rechazo (4 de noviembre)

`draftRejections` conserva las condiciones de aceptación de `validateDraft` y devuelve códigos con índice: `schema_invalid`, `empty_message`, `multiple_questions`, `duplicate_cards`, `card_not_returned`, `evidence_not_returned`, `empty_claim`, `claim_not_literal_span`, `unknown_promoted_to_known`, `known_stance_mismatch`, `unknown_wording_unrecognized`. La salida normal sigue siendo fallback cuando hay rechazo; no contiene el borrador descartado.

El evaluador fijo puede activar `diagnostics.mjs`; el servidor HTTP no lo activa. Solo admite preguntas y antecedentes de usuario de esa tanda sintética. Guarda un índice de pregunta, borrador sanitizado, códigos y hechos reducidos a alias/campo/certeza. Omite planes, historial, encabezados, URLs, fuentes, valores y texto citado del catálogo real. Reemplaza nombres de registros públicos, claves, tokens Bearer, correos y números de contacto. Una futura ejecución autorizada escribiría `runtime/draft-diagnostics.jsonl`, con permisos 0600; no se ha creado ese archivo ni hecho una llamada para generarlo. El hook no cambia la validación aunque falle su escritura.

Se aprobaron 173 pruebas offline incluyendo regresiones y HTTP local. El resultado y ledger de la primera ejecución real se verificaron por hash y permanecen intactos. El fallo histórico se acota al validador local posterior a `compose`; el borrador anterior no se conservó y no puede recuperarse con este cambio. El preflight sigue bloqueando otro intento. Próximo paso: revisar este diagnóstico y preparar una continuación explícita que conserve histórico y reserva bajo el mismo tope, sin borrar el ledger. No ejecutar nuevamente el lanzador actual ni asumir que el código de rechazo histórico está identificado.

## Continuación diagnóstica preparada, no ejecutada

Tras revisar el primer fallo, se prepara **solo un reintento diagnóstico del primer turno sintético ya terminado**, con hasta tres generaciones nuevas; no se relanza toda la tanda. Es un nuevo intento deliberado para capturar el diagnóstico, no una repetición de una solicitud incierta ni recuperación del borrador histórico. Si pasa, eso tampoco da por validados los otros 14 turnos.

Lanzador separado: `prototype/fe-v2/continue-private-key.command`. Requiere intervención manual de Peter en Terminal y la misma clave existente mediante entrada oculta; no se abrió el prompt ni se leyó una clave. El lanzador original permanece bloqueado. No borrar ni renombrar `runtime/budget.json`, `result.json`, locks o tickets para poder empezar.

`continuation.mjs` exige los hashes exactos del ledger y resultado terminal revisados, pending=null, dos generaciones y dos conteos, alcance y límite originales. Cambios de resultado, incertidumbre, lock o ticket existente hacen fallar el preflight. Bajo lock exclusivo se vuelve a comprobar y se escribe un ticket durable antes del primer envío. Un cierre inesperado deja el ticket: no hay rearranque automático. Se conservan el resultado original, la reserva US$0.005145 y todos los eventos del ledger; las llamadas futuras se anexarían al mismo ledger, sin reiniciarlo ni subir los topes de 45 conteos/generaciones o US$2. El wrapper adicional impide más de tres llamadas de generación en esta continuación.

Cota máxima conservadora después del único turno: US$0.088845; incluyendo una reserva temporal/retendida de conteo incierto: US$0.388845. No son cobros previstos. El costo calculado anterior continúa en US$0.00341625. Nuevos archivos, solo al ejecutar: `runtime/continuation-ticket.json`, `continuation-result.json` y `continuation-diagnostics.jsonl`. Un resultado con error detiene la continuación, sin enviar más preguntas. No modifica TEST, producción o bases reales.

Verificación offline: 177 pruebas aprobadas. Cubren hashes, conservación de reserva/entradas anteriores, presupuesto acumulado, ticket exclusivo y crash, bloqueo de generación incierta aun al recargar, un único turno permitido y sanitización del diagnóstico. Ledger y resultado reales se comprobaron por hash sin cambiarlos. Esta preparación no ejecutó llamadas y no creó ticket.

## Contrato de segmentos corregido offline

El redactor Responses ahora devuelve solo `segments[{text,evidence:[{evidenceId,stance}]}]` y `cardIds`. No escribe `message` ni `claims` por separado. `assembleSegments` une esos textos sin reescribirlos y deriva cada claim del mismo segmento, con lo que el texto citado es literal por construcción. El antiguo formato se rechaza; no se hace reparación difusa, inserción de frases, tolerancia de paráfrasis ni eliminación de validaciones.

Se mantienen los límites anteriores: mensaje de 700 caracteres, claim/segmento de 300, hasta ocho claims y tres tarjetas, una pregunta, IDs existentes y stance compatible con la certeza. Segmentos vacíos, citas repetidas o límites excedidos se detienen antes de revisión; sus errores tienen códigos explícitos y conservan el uso reportado para costos. El revisor obligatorio sigue evaluando implicación y cobertura de todas las afirmaciones, también las que estén en segmentos sin citas. Una cita literal de identidad no respalda que algo sea tranquilo, familiar o seguro. La revisión sigue siendo otra llamada al mismo modelo: las pruebas offline no demuestran que esa revisión semántica real sea infalible.

Se aprobaron 182 pruebas offline. Las nuevas pruebas reconstruyen la paráfrasis del evento ficticio que causó el rechazo, comprueban Unicode/espacios/puntuación sin doble redacción, límites y stances, rechazo semántico de tranquilidad/seguridad/aptitud infantil no respaldadas, y cinco turnos completos por el contrato Responses simulado (familia, sin preferencia, eventos+comida, mofongo desconocido y plato registrado). La salida semánticamente rechazada no se muestra ni modifica estado. Los mocks prueban las puertas de control; no son evidencia de calidad del proveedor real.

No se ejecutaron nuevas llamadas, no se alteraron ledger, reservas, tickets, datos reales ni publicación. Se conservan cuatro generaciones, cuatro conteos, reserva US$0.0103035 y costo calculado de generaciones US$0.006846. Los lanzadores anteriores siguen sin habilitar otra pasada. Siguiente paso propuesto: revisar el contrato y preparar un único intento controlado con los nuevos anclajes y el mismo techo acumulado US$2, capturando diagnóstico sin reiniciar nada. Solo después de resultados reales aceptables se puede planificar el resto de conversaciones; esta corrección local no los da por aprobados.

## Intento único para validar segmentos — preparado sin consumo

El nuevo lanzador manual es `prototype/fe-v2/verify-segments-private-key.command`. No usar los lanzadores de la tanda original ni del diagnóstico anterior: continúan bloqueados. En el Mac, Finder → ⌘⇧G → `/Users/pedroluciano/Documents/Codex/2026-10-31/task/findixi/prototype/fe-v2/`; abrir `verify-segments-private-key.command`, introducir la clave existente cuando Terminal la pida de forma oculta y pulsar Enter. No compartir la clave, capturas o historial. Al terminar, comunicar únicamente el resumen. No volver a abrirlo si informa bloqueo o fallo.

Este intento prueba SOLO el primer turno sintético con el contrato de segmentos corregido, con hasta tres generaciones/conteos nuevos; no valida toda la tanda. Usa la instantánea pública estática y registros ficticios, sin acceso a base real ni publicación. Un ticket durable y el lock exclusivo preceden los envíos. Un ticket, resultado o diagnóstico previo para este intento bloquea el arranque; también lo bloquean cambios en los hashes del ledger/resultado revisados, estado incierto o falta de presupuesto. Ante error no se envía otra pregunta. La ejecución se limita a tres llamadas incluso si el motor cambia; el guard mantiene US$2 y el máximo global original de 45 conteos/generaciones.

Anclajes: ledger con cuatro generaciones/cuatro conteos, pending=null, reserva acumulada US$0.0103035; resultado terminal del diagnóstico con `claim_not_literal_span`. Se conservan todos los eventos y archivos anteriores. Los nuevos resultados usarían `runtime/segments-ticket.json`, `segments-result.json` y `segments-diagnostics.jsonl`; nunca sobrescriben los de los dos intentos anteriores. La clave se pasa por pipe privado, no por archivo, argumentos ni variables nuevas de entorno.

Reserva preventiva: actualmente sigue US$0.0103035; **no se reservó ni gastó nada al preparar**. Antes del primer conteo se retendrían US$0.30 adicionales (total US$0.3103035). Tras tres pasos en los máximos permitidos, el cálculo conservador acumulado es US$0.0940035; incluyendo una provisión adicional de conteo incierto, US$0.3940035. Estas cotas incluyen reservas anteriores y conteos tratados conservadoramente; no son cobros previstos. Costo de tokens calculado previo: US$0.006846, no factura.

Pruebas offline de presupuesto y continuación: 14 aprobadas. Verifican anclajes, datos sintéticos, reserva e historial acumulados, tope US$2, ticket exclusivo incluso tras cierre, un solo turno, y rechazo de generación incierta al reintentar o reiniciar. Sintaxis Node/Python aprobada. Se verificaron los hashes de ledger y resultado antes de finalizar: intactos. No se abrió el prompt, creó ticket ni hizo llamadas. Tras la intervención manual aún habrá que revisar calidad, evidencia y costo; un `completed` aislado no equivale a validación de las 15 preguntas.
