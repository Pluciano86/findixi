# Publicación FE en TEST —1/noviembre/2026

Las dos comprobaciones reales pendientes terminaron2/2 a las22:11:16UTC con
`gpt-5.4-mini-2026-03-17`. La revisión cualitativa confirma pregunta por base del
presupuesto sin asumir total y exclusión de museos conservando menores, edades,
interior y presupuesto por persona, con desconocidos explícitos. Esta prueba usa
OpenAI real con catálogo público en instantánea, auth/DB simuladas y contexto
sintético firmado en el refinamiento; no es E2E autenticado desplegado.

133 pruebas locales aprobadas y empaquetado oficial12.1.4 satisfactorio. Código
publicado: `e14ba1c` (los commits posteriores previos solo añadían investigación).
Presupuesto total2USD;18 generaciones,19 conteos intentados, estimación acumulada
de generaciones por tokens **US$0.0639045**, no factura. Ledger conservador
**US$0.404751**, incluida reserva incierta retenida0.30. No hubo generaciones
adicionales durante publicación/verificación.

Se publicó exclusivamente el sitio `f935bb3d-8904-43cc-b67d-448fde9f7b5b`,
`test-findixi`, dominio https://test.findixi.com. Deploy final publicado y ready:
**6ae7bac03517266e7bf28243**. Contexto production significa el dominio principal
de ESTE sitio TEST, no la aplicación Findixi de producción. No hubo push Git.

El deploy reemplaza solo experience-pilot y tres recursos FE. Conserva los demás
archivos estáticos,29 funciones ajenas y sus horarios, mediante sus digests actuales.
Los cuatro archivos TEST protegidos coinciden byte por byte. La primera publicación
6ae7ba326b249f3ca50e3261 dejó el archivo memory anterior debido a duplicación de
rutas con mayúsculas/minúsculas. Se corrigió hacia delante normalizando las rutas;
la verificación final confirma todos los hashes. No se restauró un deploy anterior.

Resultado final de endpoints: GET405 method_not_allowed; origen ajeno403
origin_denied; POST sin sesión **503 configuration_pending**, donde se esperaba401.
La aserción queda reportada como fallida. El código llega a esa respuesta solo si
no obtiene SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY. Los nombres y la comprobación
ya existían en c3253a1f; no se demuestra que el bloqueo fuese preexistente. Ambos
deploys usan production/main. No se leyeron esas credenciales ni se cambiaron
sus scopes; tampoco se crearon credenciales o permisos.

**Publicado, pero no verificado como operativo con usuario real.** Siguiente paso:
comprobar presencia y ámbito runtime/functions de esas dos variables existentes
en el sitio TEST. No enviar valores en chat. Esta revisión/configuración adicional
no se realizó bajo las restricciones actuales. Después habrá que verificar login
y el recorrido autenticado, sin confundir fixtures con E2E. No se ejecutaron
escrituras de catálogo ni se tocó el sitio de producción. Un futuro despliegue Git
de main en TEST puede sustituir esta publicación manual; no se modificó el bloqueo
de publicación o la configuración Git.

Evidencia: `evidence/test-deployment-verification.json` y
`evidence/live-regression-evaluation-passed-20261101.json`.


## Diagnóstico restringido posterior del503

HEAD de los dos registros exactos, limitado al sitio TEST, devolvió200 tanto para
SUPABASE_URL como SUPABASE_SERVICE_ROLE_KEY. No se descargaron cuerpos ni se leyeron
valores. Ambos nombres existen y coinciden con los esperados por el código actual
y el contrato previo. No hay evidencia para crear o renombrar variables.

No se pudo determinar el ámbito/contexto: la API instalada no documenta una
proyección solo de metadatos y el conector del sitio ofrece listado masivo, que no
se utilizó. La navegación del panel Netlify agotó tiempo; el primer intento quedó
confirmado en about:blank antes del segundo. No se determinó si requiere login.
Por tanto, siguen abiertas disponibilidad Functions/runtime, valor del contexto
production, valor vacío o inyección de entorno. No se atribuye503a una de ellas.
No existe evidencia de respuesta previa al despliegue que pruebe503histórico.

Cambio mínimo propuesto, todavía no ejecutable con certeza: revisar solo Scopes y
Deploy contexts de esas dos variables existentes con valores ocultos; si una carece
de Functions/production, añadir exclusivamente esa disponibilidad para TEST tras
aprobación específica. No ampliar ámbitos ni crear credenciales por inferencia.
Dar acceso runtime a una service-role key es una modificación de acceso privilegiado.
No hubo nuevas generaciones, despliegues ni cambios de configuración en esta fase.
Evidencia: `evidence/test-runtime-config-metadata.json`.


## Panel recuperado y defecto concreto de empaquetado

La navegación normal desde app.netlify.com funcionó con sesión autenticada existente.
Se filtró cada registro por nombre y se leyeron solo etiquetas de ámbito/contexto,
sin inspeccionar valores/campos/copias. SUPABASE_SERVICE_ROLE_KEY:Builds,Functions,
Runtime;3valores y Production/Deploy Previews/Branch deploys. SUPABASE_URL:todos
los ámbitos,4valores, incluyendo Production. Se dejó el registro colapsado. No hay
fundamento para ampliar scopes ni crear/renombrar variables. La no vaciedad de los
valores no se inspeccionó.

Se confirmó un defecto de nuestra publicación: el manifiesto y metadata del ZIP
son bootstrap2.1.1/API2 y runtimeVersion=nodejs22.x, pero se copió build_data de la
función anterior que anunciaba2.18.0 y se subió con runtime=js. El código2.1.1 lee
process.env directamente. Se descargó sin instalar/ejecutar el paquete oficial
[serverless-functions-api](https://www.npmjs.com/package/@netlify/serverless-functions-api)
2.18.0 para comparar: ese runtime reconoce environmentVarsEncryptionKey del evento,
lee/descifra un archivo de variables y completa process.env antes del handler.
El2.1.1empaquetado carece de esa inicialización. El desajuste de protocolo es una
explicación concreta probable del503con metadata de variables correcta; no se leyó
el evento runtime real, por lo que la confirmación causal final requiere corregir
el paquete/metadatos y comprobar401sin sesión.

Corrección mínima propuesta: para experience-pilot tomar build_data y runtimeVersion
del manifiesto del paquete nuevo, no del deploy anterior. Alternativa preferible
para conservar inicialización moderna: reconstruir con bootstrap oficial2.18.0o
posterior y anunciar exactamente la versión realmente incluida. En ambos casos
mantener credenciales, ámbitos, contextos y las demás funciones intactos. La
comprobación POST sin sesión no genera consumo OpenAI. No se volvió a desplegar
en esta fase de diagnóstico read-only. Evidencia y propuesta concreta:
`evidence/test-runtime-packaging-diagnosis.json`.


## Corrección publicada y503resuelto

Deploy final **6ae7bfdbf99b1b527aa605a2**, ready y publicado en TEST. Se reconstruyó
en directorio temporal con el bundler oficial12.1.4 y bootstrap oficial2.18.0, sin
modificar herramientas globales. Manifiesto y ZIP coinciden:bootstrap2.18.0/API2,
nodejs22.x,stream. El bundle de aplicación es idéntico byte a byte al validado.

El intento no publicado6ae7bed9ce92b029f2fe10b9 exigía también cuatro ZIP ajenos.
El guard no los sustituyó por compilaciones locales. Se inspeccionó su estado,
se canceló (error confirmado, nunca publicado) y se publicó limpiamente el paquete
moderno coincidente. No se repitió una operación de resultado incierto. Todas las
demás funciones y horarios quedaron con sus huellas originales.

Verificación22:41:19UTC: **POST sin sesión401login_required**, GET405y origen ajeno403.
Los siete recursos coinciden, incluidos cuatro protegidos; el resto de archivos y
funciones se preservan. El503desapareció tras corregir solo el bootstrap/runtime,
sin cambiar variables, valores, ámbitos, permisos o catálogo. Esto confirma que
el defecto de publicación afectaba la inicialización del entorno. No se afirma
cuál parte aislada del cambio (bootstrap/metadata/runtime) era suficiente por sí sola.

Se agregó `function-deploy-metadata.mjs` para derivar la configuración del paquete
nuevo y rechazar ZIP/metadata discrepantes o runtime genérico. Pasan **135 pruebas
locales**, incluidas dos regresiones del defecto observado. No hubo nuevas
llamadas OpenAI; el ledger conserva18generaciones,19conteos y reserva0.404751/2USD.
La validación funcional previa sigue siendo OpenAI real con DB/auth simuladas.
**El recorrido autenticado en navegador no fue probado**; los controles y paquetes
publicados sí quedaron verificados. Producción y datos de catálogo no se tocaron.
Evidencia final: `test-deployment-verification.json` y `test-runtime-correction.json`.


## E2E autenticado completado —1/nov23:16UTC

Peter autorizó guardar los dos turnos ficticios con memoriaON. Se enviaron una sola
vez desde Chrome/TEST con su sesión existente. Primer turno: presupuesto50 sin
base, Ponce, dos hijos5/9 y techo; respuesta preguntó por persona o grupo. Segundo:
“Son50por persona. No quiero museos.” Conservó techo/presupuesto en la respuesta,
no ofreció museos y explicitó ausencia de evidencia para opciones bajo techo.
Ambas cargas mostraron “Un momento…” y envío deshabilitado; terminaron normalmente.
No hubo doble envío ni reintento. Se confirmó persistencia de ambos textos exactos
una vez cada uno en una pestaña nueva, sin exportar el resto del historial.

Esto sí usa navegador, autenticación y base reales, a diferencia de las pruebas
previas con fixtures. La UI de resultados vacíos no muestra valores internos de
grupo/localidad; no se decodificó token de sesión para verificarlos. Se informa
esa limitación de observabilidad; pruebas conversacionales anteriores cubren el
estado exacto. Preferencias, consentimiento y memoria existente no se modificaron.

Se conservó la reserva E2E completa1.2396USD: total conservador **1.644351/2USD**,
incluidos los0.30inciertos anteriores. No es factura ni cargo observado. Los18
conteos de generaciones con usage previo se mantienen separados de las2nuevas
llamadas inferidas por rutas exitosas sin tarjetas; cota previa permitía hasta4.
No se expone usage exacto en el frontend, por lo que no se inventa costo adicional.
No hubo más consultas, despliegues o escrituras de catálogo/producción. Evidencia:
`evidence/authenticated-e2e-results.json`. FE quedó con la conversación visible.


## Corrección de contexto mixto publicada —23:38UTC

Peter autorizó explícitamente publicar a7e0560. Deploy **6ae7cd5cb0d7a4fad7a8bca6**,
ready y confirmado publicado en https://test.findixi.com. Se verificó el estado
remoto previo6ae7bfdbf99b1b527aa605a2 y se preservó el snapshot fresco de todos los
archivos y demás funciones/horarios. Solo cambió experience-pilot. No hubo cambios
de variables, claves o scopes. Manifiesto auténtico:bootstrap2.18.0/API2,nodejs22.x,
stream; digest del ZIP publicado9b277a082d717cb94a6ae5f11cb196c0374e328e622789cc3ce607ce6ac7474c.

138pruebas pasaron sobre el commit final, incluida regresión que falla en el handler
anterior con el texto de eventos vacíos reportado por Peter. Build moderno pasó.
Verificación publicada:POSTanónimo401,GET405,origenajeno403; función/digest/runtime
correctos, siete recursos verificados y todos los archivos estáticos preservados,
incluidos los cuatro protegidos. Las otras funciones mantienen sus digests/horarios.

La corrección de referencias y menú está validada **offline con fixtures**. No se
hizo replay OpenAI facturable del diálogo nuevo ni se guardaron nuevas consultas.
Los dos E2E reales anteriores corresponden al deploy previo; no se presentan como
E2E de esta regresión. Producción y catálogo no se modificaron. Evidencia:
`evidence/mixed-context-test-deployment.json` y
`evidence/mixed-context-reference-regression.json`.
