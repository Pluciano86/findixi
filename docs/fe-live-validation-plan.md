# Validación real pequeña de FE — autorizada; acceso seguro pendiente

## Alcance y modelo

Una sola pasada del candidato local: **4 conversaciones sintéticas, 10 turnos, como máximo 20 solicitudes de generación y 20 comprobaciones previas de tokens**. Cubre familia y edades, económico frente a gratis, techo, presupuesto por persona/total, exclusiones, cambio de municipio y cercanía sin ubicación. No incluye reintentos automáticos ni publicación.

El candidato actual usa **`gpt-5.4-mini-2026-03-17`**, con `reasoning.effort=none`. La comparación, compatibilidad y precios están en [fe-model-choice-20261031.md](fe-model-choice-20261031.md). El valor efectivo de TEST sigue sin confirmar: no se listaron sus variables. La documentación de GPT-5.4 mini publica USD 0.75 de entrada, USD 0.075 de entrada en caché y USD 4.50 de salida por millón de tokens. No se hizo ninguna llamada real para comprobar disponibilidad de cuenta y no habrá sustitución automática.

La autorización del usuario para hasta USD 0.50 y publicación solo TEST después de validar ya fue recibida. El acceso restringido posterior a `OPENAI_KEY` devolvió una variable marcada como secreta con valores enmascarados. No se recibió una clave utilizable, no se guardó ni imprimió una y no se ejecutó consumo.

## Tope y mecanismo implementado

**Tope propuesto: USD 0.50 para esta única pasada.** Se aplica en `tools/fe/live-budget.mjs`, alrededor de todas las solicitudes de OpenAI; no depende de un aviso de presupuesto del dashboard.

Antes de cada generación se usa el endpoint oficial `POST /v1/responses/input_tokens`, con los mismos datos, instrucciones, herramientas y esquema de salida. Se rechazan más de 8,000 tokens de entrada, más de 2,200 de salida, solicitudes de más de 50 KB, modelos no autorizados, herramientas integradas, almacenamiento de Responses o preferencias personales. El endpoint de conteo contempla también tokens de formato y herramientas.

La contabilidad usa enteros en nanodólares y reserva antes de despachar. Para un conteo se retienen conservadoramente USD 0.30, el equivalente a una entrada de toda la ventana publicada de 400,000 tokens a la tarifa indicada. Al recibir el conteo se sustituye esa reserva por el equivalente del coste de esa entrada; **no se afirma que OpenAI cobre el conteo**, se incluye esa cantidad como margen conservador. Antes de generar se reserva el coste de la entrada contada más la salida máxima. Al recibir uso válido se ajusta a los tokens reportados, sin descontar caché.

Si hay timeout, uso desconocido, un modelo distinto, error del proveedor o un límite alcanzado, se conserva la reserva pertinente y se detiene toda la pasada. No hay solicitudes paralelas ni reintentos automáticos. El registro de gasto se conserva entre procesos; una repetición no reinicia el tope combinado. Una solicitud anterior incierta bloquea la continuación. No se inicia un conteo si su reserva haría superar USD 0.50; por esa precaución la evaluación puede detenerse antes de completar los casos aunque el coste estimado sea menor.

Con los máximos admitidos, 20 generaciones costarían como máximo USD 0.318: 160,000 tokens de entrada y 44,000 de salida. Reservar además otro coste completo de entrada para los 20 conteos eleva la cuenta conservadora a **USD 0.438**. El tope de USD 0.50 deja margen sin autorizar gasto adicional. Es un límite local basado en los precios oficiales consultados y los límites del proveedor, no una certificación de factura ni un cambio de límites de la cuenta.

Fuentes: https://developers.openai.com/api/docs/guides/token-counting y https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count

## Datos y acceso mínimos

Se enviarán a OpenAI exclusivamente preguntas sintéticas, el estado derivado de esas preguntas y fragmentos del catálogo público. Las fuentes están guardadas en `evidence/approved-places-readonly-20261031.json` y `evidence/public-search-catalogs-20261031.json`: 230 registros con fuente aprobada —229 elegibles—, 78 municipios, 7 áreas y 15 categorías de eventos. No se consultan preferencias ni historial de cuentas, no se envían coordenadas personales y no se consulta una base de datos durante esta pasada. `store:false` permanece activado; esto no equivale a retención cero del proveedor.

La autenticación y el transporte de base de datos del evaluador se simulan mediante un adaptador aislado que solo permite las tablas públicas anteriores, devuelve memoria vacía y no tiene métodos de escritura. La firma utiliza material aleatorio efímero del propio proceso, que no es una clave de servicio. **La prueba validará OpenAI real y la lógica del candidato sobre datos públicos reales en instantánea; no validará autenticación real, RLS, transporte de Supabase ni la interfaz autenticada.**

Solo hace falta una clave OpenAI existente de Findixi, cargada temporalmente en `OPENAI_KEY` o `OPENAI_API_KEY` del proceso. La autorización solicitada debe limitar cualquier lectura de configuración a esa clave concreta del sitio TEST `f935bb3d-8904-43cc-b67d-448fde9f7b5b`, por un método que consulte una sola variable y entregue su valor directamente al proceso. No se autoriza listar variables, recuperar secretos de otros proyectos, imprimir valores, guardarlos en archivos, pasarlos como argumentos de comandos o crear credenciales. Si no existe un método restringido disponible o el proveedor no permite recuperar la clave, se detiene y se solicita su provisión por un canal seguro, nunca por chat. No se ha intentado esa lectura de clave.

Con la clave ya suministrada de forma segura y la autorización recibida, el comando contiene solo opciones no secretas:

```sh
FE_LIVE_EVAL_APPROVED=YES FE_OPENAI_MODEL=gpt-5.4-mini-2026-03-17 npm run eval:experience:live
```

El informe guarda únicamente casos sintéticos, respuestas basadas en el catálogo, IDs públicos, métricas de tokens y reservas de gasto. No guarda cabeceras, claves ni tokens de autenticación. Una nueva pasada pagada no está incluida en esta autorización.

## Sesión e interfaz

Se verificó el navegador existente: al seguir «Cuenta» desde TEST apareció **«Iniciar Sesión»**, sin una sesión Findixi utilizable confirmada. La automatización nativa indicó que el Mac estaba bloqueado, aunque la navegación del navegador funcionó. No se ingresaron credenciales, no se enviaron preguntas a FE ni se solicitó SMS u OTP.

La pasada anterior **no necesita que Peter inicie sesión**. La comprobación posterior de la interfaz con autenticación real sigue pendiente: en ese momento el usuario deberá iniciar sesión en la interfaz normal, sin compartir su contraseña por chat. No se debe probar por error el código antiguo publicado y atribuirle el resultado al candidato local; tampoco se autoriza desplegar para resolver esa diferencia.

## Revisión local adicional

La revisión corrigió tres defectos: guardado desde pestañas obsoletas que podía reactivar consentimiento, crecimiento de tokens firmados con texto Unicode y clasificación de ausencia de interior como prueba de exterior. El historial ordinario ahora usa un UPDATE condicionado a `consent=true` y nunca vuelve a escribir consentimiento. El contexto compacto conserva requisitos efectivos y firma ligada al usuario. Las pruebas adicionales cubren revocación concurrente, límites acumulados de gasto, fallos inciertos del proveedor, ausencia de credenciales y restricciones del adaptador.

Se identificó también una limitación editorial: los 229 lugares utilizables no tienen evidencia textual explícita de interior/cubierta en la instantánea. FE debe reconocerlo; no se resuelve inventando esa característica ni cambiando los datos.

## Acción mínima pendiente

No hace falta repetir la autorización. El usuario debe abrir [el lanzador local](../tools/fe/evaluate-private-key.command) en Terminal e introducir la clave **existente** en su entrada oculta. No debe enviarla por chat. El lanzador entrega la clave directamente al proceso de evaluación, no a un archivo, y conserva el límite combinado de USD 0.50 mediante el registro compartido.

La lectura masiva de variables de Netlify continúa denegada y no se reintentó. La consulta restringida de la clave, autorizada después, fue permitida pero el proveedor no entregó su valor. No se desactivarán protecciones, no se creará otra credencial y no se publicará una versión sin validar para intentar extraerla.
