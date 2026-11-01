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
