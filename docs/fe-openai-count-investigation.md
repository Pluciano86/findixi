# Conteo incierto: evidencia de Platform y documentación

Se revisó la sesión Chrome ya autenticada de OpenAI Platform, organización Personal,
Default project. No fue necesario iniciar sesión ni leer claves o tokens de acceso.
Solo se cambiaron filtros de visualización. No se descargó la exportación porque
su diálogo inicial abarcaba otros proyectos/fechas; no se conservaron conversaciones
ajenas visibles en la lista de logs.

El panel de [uso de Responses](https://platform.openai.com/usage/chat-completions),
filtrado al1/noviembre/2026 e intervalo1m, mostró exactamente **16 solicitudes de
modelo,46836 tokens de entrada y4417 de salida**, coincidentes con el ledger local.
La vista semanal mostraba US$0.04 redondeados, incluyendo actividad previa; no sirve
como factura ni como cargo atribuible al conteo incierto. Los logs de Responses,
filtrados al1/noviembre, mostraron **0 resultados**. No se encontró recibo específico
del intento20:41:05UTC. La ausencia del registro no demuestra falta de transmisión.

[La documentación del dashboard](https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs)
indica UTC, selector de proyectos independiente y resolución1m para uso, distinta
de facturación. No establece aquí un plazo de actualización del dashboard Standard.
La mención oficial de hasta5 minutos en Scale Tier no se trasladó a esta cuenta
Personal. Los datos agregados y redondeados no resuelven por sí solos un intento.

[El conteo oficial](https://developers.openai.com/api/docs/guides/token-counting)
calcula la entrada antes de generar una respuesta e incluye estructura/herramientas;
no es un generador de resultados. La [referencia del endpoint](https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count/)
define POST `/v1/responses/input_tokens` y objeto `response.input_tokens`. En esas
páginas y la [tabla de precios](https://developers.openai.com/api/docs/pricing)
consultadas no se localizó una tarifa específica ni garantía explícita de gratuidad
del endpoint. No se interpreta esa ausencia como cobro ni como costo cero.

[Los controles de datos](https://developers.openai.com/api/docs/guides/your-data)
describen retención de estado de Responses; FE usa `store:false`. Esta vista de
respuestas almacenadas no proporciona evidencia concluyente del conteo separado.
[Los errores oficiales](https://developers.openai.com/api/docs/guides/error-codes)
distinguen conexión, timeout, autenticación y respuestas HTTP. Nuestro
`evaluation_token_count_uncertain` es una clasificación local que borró el error
original; no identifica cuál de esas categorías ocurrió. No se desactivó TLS,
se modificó proxy ni se siguieron sugerencias externas de reintentar.

Falta el error original o un recibo/status del proveedor que vincule proyecto,
endpoint y20:41:05UTC. No se guardó `x-request-id`. Una ausencia en logs o agregados
no permite cerrar la incertidumbre. Se mantuvieron **US$0.3901305 reservados**,
US$0.1098695 bajo el tope y el bloqueo intacto. Hash del ledger sin cambios:
`9a84613ffedb332d9b17473c30282374dabd72c0e2a72be43beacd6bc150bc9f`.

Continuación segura: obtener confirmación de solo lectura del proveedor sobre ese
conteo y su facturación usando la cuenta existente, sin enviar claves. No se envió
ningún mensaje. No pedir otra ejecución ni repetir el conteo incierto. Si no existe
evidencia concluyente para reconciliarlo, las dos comprobaciones y el despliegue
TEST siguen bloqueados bajo el tope original. No ampliar presupuesto ni crear
credenciales para resolverlo.

Evidencia estructurada: `evidence/openai-platform-readonly-review.json`.


## Reevaluación del reintento: guard local, no prohibición de OpenAI

El conteo es un cálculo previo sobre entrada/herramientas, no una generación. En
nuestro payload no hay conversation ID, previous response ID, archivos externos
ni herramientas hospedadas ejecutables. Repetir ese cálculo es semánticamente de
solo lectura para Findixi y no duplicaría una generación. La [guía oficial](https://developers.openai.com/api/docs/guides/token-counting)
y la [referencia](https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count/)
respaldan esa distinción; no constituyen una garantía de facturación gratuita de
intentos separados. OpenAI no denegó el reintento: el freno era nuestro guard.
Contactar soporte no es un requisito impuesto por la API ni la única vía técnica.

Se implementó `tools/fe/plan-count-retry.mjs`, un planificador puro sin HTTP ni
entrada de secretos. Demuestra cómo cerrar administrativamente el count desconocido
para reintentar conservando sus300000000 nanodólares, todos los eventos y contadores.
Devuelve ese estado candidato separado, sin escribirlo en el ledger real. Rechaza
cerrar generaciones inciertas. El candidato no se instala si la nueva reserva no
puede demostrarse bajo el tope; no se usa la reserva vieja para pagar dos intentos.

Para el caso actual el plan **no aprueba un lanzador real**. Quedan US$0.1098695.
La política actual de conteo pide US$0.30 antes de otro count. Evitar ese endpoint
mediante generación directa necesita una cota de la entrada completa. La [ficha
actual de GPT5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini)
publica400000 de contexto y tarifas0.75/4.50 USD por millón: el límite conservador
con2200 de salida es US$0.3099 por generación. No significa que nuestro prompt
pequeño cueste eso; es la cota documentada que sí conocemos. Dos llamadas necesitan
un límite conjunto de120092 tokens de entrada para caber en el saldo disponible.

Se investigó una cota por UTF8 y ancla previa:3487 tokens contados por el proveedor,
con huella del esquema reconstruida desde `a95315a`. Esa reconstrucción queda en
`evidence/text-envelope-bound-anchor.json` marcada explícitamente como **NO
ACEPTADA COMO COTA RIGUROSA**. No se guardó la huella del payload original en la
llamada real. Además contar bytes acota el texto literal, no demuestra por sí solo
la tokenización completa del formato interno de Responses y funciones. El [cookbook
oficial de tiktoken](https://developers.openai.com/cookbook/examples/how_to_count_tokens_with_tiktoken)
advierte que los conteos de mensajes son estimaciones dependientes del modelo y que
las funciones añaden tokens. No se reemplazó esa parte desconocida por un margen
arbitrario ni se activó una garantía de gasto basada en la huella reconstruida.
No se encontró un parámetro de límite de entrada configurable y documentado para
este contrato de Responses equivalente al límite de salida. Los límites de
truncación de Realtime corresponden a otro contrato y no validan este motor.

Esto deja una restricción de ingeniería precisa, no una exigencia de soporte: hace
falta una cota verificable de la entrada **completa** para estos payloads o evidencia
contractual del costo del count que permita presupuestar otro cálculo. Una huella
y recibo de conteo completo idéntico permitirían reutilizar conteos sin repetir
la solicitud; no existen para los dos payloads actuales. Cambiar modelo/endpoint
cambiaría qué implementación se valida y no se hizo para fabricar un resultado.

También se corrigió el estado del guard: si una reserva es rechazada antes del
despacho, no inventa `pending=count` o `pending=generation`. Pasan **131 pruebas
offline**, incluidas conservación de reservas e histórico al planificar cierre,
rechazo de generaciones inciertas y cero despacho ante falta de presupuesto.
El ledger real conserva el mismo hash y US$0.3901305; no se pidió la clave ni se
realizaron llamadas, deploys o mensajes externos. Resultado del planificador:
`evidence/retained-count-retry-plan.json`.


## Total acumulado autorizado de US$2.00 —1/nov21:12:23UTC

Peter autorizó subir el **total conjunto** a US$2.00 exclusivamente para las dos
correcciones pendientes. Se aplicó con el planificador probado, manteniendo todos
los eventos,16 generaciones,17 conteos y **US$0.3901305** reservados. El count
incierto queda registrado en `closedUnknownAttempts` como desconocido cerrado para
reintento, conservando300000000 nanodólares; no se declara gratis ni reconciliado.
La operación limpia `pending/stopped` solo administrativamente. La causa original
sigue desconocida y la reserva no se libera. `budgetAuthorizations` registra el
límite previo, el nuevo total y el alcance autorizado.

El preflight exige espacio para **ambos conteos y ambas generaciones** antes de
pedir una clave:2×(US$0.30+US$0.3099)=US$1.2198 de reserva adicional conservadora;
con lo anterior, máximo simultáneo planificado **US$1.6099305**, inferior aUS$2.00.
Se conservan el modelo fijado, los límites de entrada/salida, diagnósticos seguros,
peticiones secuenciales y ausencia de reintentos automáticos. El límite global
sigue siendo20 generaciones y esta continuación admite solo dos nuevas (hasta18).
Se bloquean narraciones adicionales no previstas antes de cualquier consumo.
Un nuevo resultado incierto vuelve a congelar la ejecución; nunca se cierra una
generación incierta para repetirla.

`verify-observed-failures.command` usa el mismo prompt de entrada oculta y comprueba
localmente alcance/presupuesto antes de pedir la clave. Se probó desde una sesión
no interactiva: salió con código2 antes de pedir clave o enviar HTTP. Las pruebas
con proveedor simulado verificaron migración del ledger, conservación de reservas,
histórico/autorización tras dos llamadas, techo de dos generaciones y rechazo de
una tercera sin red. Pasan **133 pruebas offline** y verificación de sintaxis.
No se efectuaron llamadas OpenAI reales ni despliegues durante esta preparación.

Cuando Peter esté en el Mac, abrir manualmente:
`/Users/pedroluciano/Documents/Codex/2026-10-31/task/findixi/tools/fe/verify-observed-failures.command`
e introducir allí la clave existente de forma oculta. No enviarla por chat. El
lanzador realiza exclusivamente las dos comprobaciones pendientes; no publica.
TEST continúa condicionado a validación real satisfactoria. Producción y catálogo
siguen intactos. Preflight: `evidence/retained-count-retry-plan-total-2usd.json`.
