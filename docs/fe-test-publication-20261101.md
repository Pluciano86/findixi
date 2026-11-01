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
