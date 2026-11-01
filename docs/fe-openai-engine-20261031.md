# FE con OpenAI — candidato local del 31 de octubre de 2026

**Estado: implementación revisable y validada localmente; pendiente de evaluación conversacional con OpenAI real. No publicado.**

Propietario: Findixi / Peter. Base: `c3253a1fce97c3295988f5a7c70e458a00f632de`, rama remota `recovery/experience-test-20260917`. Trabajo aislado en `work/fe-openai-engine`. `main` no contenía FE. El repositorio original del Mac tenía numerosos cambios y no se modificó.

## Comportamiento implementado

OpenAI interpreta cada turno mediante Responses API y una única función `search_catalog`, con esquema estricto. El servidor vuelve a validar todos los campos, categorías e identificadores antes de ejecutar consultas propias de Findixi. El modelo no recibe SQL, credenciales de Supabase ni capacidad de escritura.

La búsqueda representa destino, categorías, fechas, presupuesto por persona o total, adultos, menores, edades, preferencias económicas, ambiente interior/cubierto, exclusiones, cercanía y horario regular. “Gastar poco” conserva opciones de pago: no equivale a gratis. Un presupuesto ambiguo pide su base; un total sin tamaño del grupo pide adultos y menores. Las cantidades y edades no crean garantías de aptitud infantil ni requisitos de sillas altas.

Los filtros duros se aplican antes de limitar tarjetas. Los resultados se ordenan por afinidad, evidencia disponible, fecha de consulta cuando existe y distancia pertinente. Ya no se antepone un lugar por tener un nombre fijado en código. Los precios de menús no se tratan como gasto por persona. Sin tarifas completas de un grupo, solo una entrada explícitamente gratis permite confirmar el presupuesto total; no se incluyen consumos ni cargos adicionales.

Los horarios compartidos entre servidor y navegador usan el calendario de Puerto Rico, contemplan turnos del día anterior que terminan después de medianoche y conservan “desconocido”. La interfaz identifica el dato como horario regular; no confirma feriados, apertura excepcional, inventario ni reservas.

OpenAI puede seleccionar índices de evidencia para una recomendación, pero el servidor redacta los hechos con nombres y datos de las filas consultadas. Se rechazan índices fuera de rango, herramientas distintas, JSON inválido y respuestas incompletas. Las preguntas de detalle y los planes mixtos usan hechos y plantillas del servidor. También las aclaraciones se redactan por servidor: no se devuelve texto libre del modelo con nombres o precios inventados. Un fallo de red en la redacción conserva las tarjetas y una respuesta respaldada por datos.

## Sesión y consentimiento

El contexto temporal se devuelve en un token firmado, ligado al usuario autenticado y con vencimiento de dos horas. Contiene el estado efectivo de la búsqueda, hasta ocho preguntas y la última respuesta del servidor. Los requisitos estructurados sobreviven aunque una pregunta salga de esa ventana. La firma impide alterar el contexto o reutilizarlo con otra cuenta. El token está firmado, **no cifrado**; permanece en memoria del navegador y no se guarda en almacenamiento persistente. La clave de servicio solo deriva la firma en el servidor y nunca se envía al cliente o al modelo.

Todos los pedidos a OpenAI usan `store:false`. Esto desactiva el almacenamiento de Responses; no constituye una afirmación de retención cero ni modifica las políticas de registros del proveedor.

El historial y las preferencias persistentes requieren consentimiento explícito. Responder no activa memoria. Desactivar memoria borra los datos guardados mediante la acción explícita de la interfaz; borrar historial no vuelve a activar consentimiento. Las preguntas de detalle tampoco se convierten en requisitos permanentes. No se borraron registros existentes en la base durante este trabajo; los datos heredados de cuentas sin consentimiento se ignoran.

## Evidencia real y preservación de TEST

Se consultó únicamente en lectura el proyecto Supabase Findixi `zgjaxanqfkweslkxtayt`. El catálogo contiene 230 filas activas con fuente aprobada: 82 con `verificado_fuente_aprobada` y 148 con `verificado_mencion_municipal`. Una está marcada temporalmente cerrada. El filtro devuelve **229 lugares utilizables en 12 municipios**. Otras 1,549 filas activas están pendientes o parcialmente verificadas; se conservan en la base y se excluyen de recomendaciones. No se fijó manualmente una lista de IDs: se respetan las marcas editoriales vigentes.

La existencia de un lugar verificado no confirma automáticamente su admisión o sus horas. Se invalidan como hechos los valores inferidos, heredados, desconocidos, históricos o con conflictos de fuentes. En la instantánea real, 99 filas tienen el booleano de gratuidad registrado, pero solo siete lugares elegibles permiten confirmar entrada gratis con la certeza disponible. **No hay evidencia textual explícita de interior/cubierta entre esos 229 registros.** Una exigencia estricta de techo devuelve falta de confirmación y ofrece consultar museos/galerías para verificarlo; no convierte “museo” en techo confirmado. La ampliación de datos editoriales sigue siendo trabajo distinto.

El Museo de Arte Contemporáneo de Puerto Rico, ID 11625, está en San Juan. Está marcado `no_verificado` y no se promueve a verificado por su corrección geográfica.

Se identificaron y preservaron exactamente las cuatro versiones públicas de TEST que diferían de la rama base: `public/js/lugares.js`, `public/js/perfilLugar.js`, `public/js/horariosLugar.js` y `public/perfilLugar.html`. Se incorporaron sus bytes existentes al candidato sin modificar su lógica. La evidencia conserva copias y hashes en `evidence/deployed-static/`. Los dos archivos originales de FE publicados coincidían con la base antes de esta implementación. La URL `js/listadoLugares.js` no existe; el listado usa `js/lugares.js`.

No se recuperó el parche histórico descrito como de 96 pruebas. Se conservaron las pruebas presentes en la rama y se añadieron las de este candidato; no se afirma haber ejecutado aquellas 96.

## Validación reproducible

Desde la raíz del repositorio:

```sh
npm run test:experience
node --test tests/*.test.js shared/projectionsCalculator.test.js
npm run qa:web-public
npm run build:experience:local
git diff --check
```

La suite completa inicial pasó **104 pruebas**, sin fallos ni omisiones. Incluye siete escenarios de endpoint con conversaciones de varios turnos, privacidad del historial, correcciones de ubicación, presupuesto, techo, exclusiones, horarios nocturnos, fechas y comedia, fallos del proveedor, firma y vencimiento de sesión, consultas de solo lectura y validación del esquema. Los escenarios de endpoint usan respuestas de modelo y base de datos controladas: verifican el recorrido del código, **no la comprensión de OpenAI real**. Los ejemplos guardados en `evidence/conversations/` lo declaran expresamente. Otra prueba usa las 230 filas reales descargadas en lectura para comprobar el conjunto de 229 y las reglas de certeza.

`qa:web-public` pasó. Se verificó sintaxis y ausencia de errores de whitespace. No hay comando de lint configurado en este repositorio. El empaquetador oficial `@netlify/zip-it-and-ship-it` 12.1.4 compiló las funciones localmente con esbuild. El comando de CLI intentó escribir su configuración global y recibió `EPERM`; se completó el mismo empaquetado con la biblioteca oficial, que no necesita modificar preferencias ni acceder a tokens. El comando reproducible requiere una instalación local de Netlify CLI que incluya ese empaquetador. No hubo despliegue.

Archivos de evidencia: `evidence/local-tests.tap`, `evidence/web-smoke.log`, `evidence/functions-build-direct.log`, `evidence/approved-places-readonly-20261031.json` y `evidence/conversations/`.

## Puerta pendiente: conversaciones reales

El plan actualizado y acotado está en [fe-live-validation-plan.md](fe-live-validation-plan.md). La revisión adicional deja **120 pruebas locales aprobadas**, incluido el control de USD 0.50 y los casos de privacidad concurrente. Se propone una única pasada de cuatro conversaciones y diez turnos, con OpenAI real, catálogo público en instantánea y autenticación sintética. No necesita una sesión Findixi ni acceso a claves de Supabase. **No valida autenticación real, RLS, transporte de base de datos o la interfaz autenticada.**

No se ha ejecutado consumo. La autorización ya fue recibida, pero el evaluador necesita la clave OpenAI existente por el canal seguro local; Netlify devolvió únicamente valores enmascarados. No hay clave disponible en el entorno actual. La revisión automática rechazó la lectura de todas las variables de Netlify por riesgo de exponer secretos ajenos; esa acción no se ejecutó ni se reintentó por otra vía. El valor efectivo del modelo en TEST continúa sin confirmar. El candidato reemplaza el predeterminado deprecado por `gpt-5.4-mini-2026-03-17`, con razonamiento `none`, precios verificados y sin sustitución automática. La comparación con GPT-6 Luna y GPT-5.6 Luna está en `fe-model-choice-20261031.md`.

La interfaz publicada tampoco contiene el candidato; su comprobación autenticada sigue pendiente. El navegador mostró la pantalla de inicio de sesión. No se enviaron preguntas ni se ingresaron credenciales. El piloto conserva el sitio TEST y el límite existente de 10 consultas/minuto por IP/dominio. No se añadió cuota distribuida por usuario. Publicar únicamente en TEST fue autorizado después de validar; no se publicó porque esa condición sigue pendiente. Producción y push quedan fuera de la autorización.

## Fuentes técnicas

- OpenAI: https://developers.openai.com/api/docs/guides/function-calling
- OpenAI: https://developers.openai.com/api/docs/guides/migrate-to-responses
- Supabase: https://supabase.com/docs/reference/javascript/select
- Supabase: https://supabase.com/docs/reference/javascript/using-filters

Se consultaron la documentación oficial de OpenAI y las referencias de Supabase. El acceso web al índice Markdown de cambios de Supabase devolvió un tipo de contenido no admitido; se verificó el contrato real de las columnas con consultas de lectura al proyecto existente. No hubo cambios de esquema, permisos ni dependencias.


## Validación real del 1 de noviembre: detenida, pendiente de nueva entrada oculta

El candidato `a95315a` recibió una ejecución real del lanzador, finalizada a las
20:20:19 UTC. El modelo respondió como `gpt-5.4-mini-2026-03-17`. La primera
conversación (`family-roof-refinement`) falló una aserción en su primer turno.
No se ejecutaron los otros tres escenarios (`budget-clarification`,
`negative-and-destination-change`, `location-is-required`). La respuesta HTTP200
con lugares públicos no prueba que se conservaran correctamente las restricciones.
El informe antiguo solo guardó `ERR_ASSERTION`, por lo que no permite determinar
cuál restricción falló ni atribuir la causa. Se conserva sin alteración en
`evidence/live-evaluation-attempt-1.json`.

La revisión estática posterior corrigió un defecto independiente y confirmado:
una etiqueta `detalle` del modelo solo puede omitir parches de restricciones si
existen resultados anteriores revalidados del tipo solicitado. Sin esos resultados
se procesa como búsqueda. Se añadió regresión para consulta inicial y resultados
anteriores desaparecidos, y se explicitó la regla en las instrucciones del modelo.
El evaluador ahora guarda restricciones efectivas y detalle de la aserción
(solamente datos sintéticos), sin claves ni tokens de sesión. Estas correcciones
pasan **121 pruebas locales**, `qa:web-public` y empaquetado oficial de funciones
con `@netlify/zip-it-and-ship-it`12.1.4. No se afirma que hayan resuelto el fallo
real hasta repetir la evaluación.

El registro durable permanece intacto: dos generaciones, dos conteos, sin llamada
pendiente, sin parada por presupuesto. Uso registrado:3887 tokens de entrada y392
de salida en generaciones. Estimación por tokens a las tarifas ya verificadas:
**US$0.00467925**, no factura. El guardia reserva conservadoramente
**US$0.0075945** incluyendo los conteos; quedan US$0.4924055 bajo el máximo
conjunto US$0.50. No reiniciar `evidence/live-budget-ledger.json`.

El proceso ya terminó y la clave temporal no está disponible para otra llamada.
Para continuar, Peter debe abrir nuevamente `tools/fe/evaluate-private-key.command`,
introducir allí la clave existente con entrada oculta y pulsar Enter. No requiere
renovar los permisos existentes. El agente no abrirá Terminal por otra vía tras la
denegación del control del Mac. No se publicó TEST ni producción, ni se cambió el
catálogo. La evaluación pendiente sigue usando OpenAI real con autenticación y
transporte de base de datos simulados; no verifica el recorrido autenticado real.


## Segundo intento real del 1 de noviembre

Finalizó a las20:28:10 UTC y vuelve a detenerse en el primer turno de
`family-roof-refinement`. Esta vez el diagnóstico demuestra la omisión:
`menores=null`, aunque `edades_menores=[5,9]` y
`presupuesto_preferencia=economico`. La clasificación fue `busqueda`, por lo que
el defecto de contexto corregido antes no explica este segundo fallo. Informe
inalterado: `evidence/live-evaluation-attempt-2.json`. Los otros tres escenarios
siguen sin ejecutarse.

Se reforzó la extracción de cantidades escritas en las instrucciones y se agregó
una recuperación conservadora del número explícito de menores omitido por el
modelo. Solo rellena un campo nulo en una frase afirmativa de grupo, sin negaciones,
alternativas o cantidades múltiples. Para hijos exige además que la lista de
edades menores reconocidas corrobore la cantidad. No infiere adultos ni sustituye
cantidades ya extraídas; los demás casos quedan bajo interpretación/aclaración.
La regresión reproduce exactamente el estado omitido registrado en el segundo
intento. Pasan **123 pruebas locales**, revisión web y empaquetado. Esta corrección
todavía no se ha validado con OpenAI real.

Acumulado intacto: cuatro generaciones, cuatro conteos, sin llamadas pendientes.
Estimación de generaciones por tokens: **US$0.00941925**. Ledger conservador:
**US$0.01527 de US$0.50**, quedan US$0.48473 y16 llamadas de generación bajo el
mismo límite de20. La clave temporal desapareció al terminar el lanzador: para
continuar es necesaria otra entrada oculta manual en el mismo `.command`.
No se desplegó ningún candidato ni se modificó catálogo/producción.


## Tercer intento y revisión cualitativa

Finalizó a las20:32:49 UTC: cuatro escenarios, diez turnos y cero aserciones
fallidas del evaluador anterior. Se preserva en `live-evaluation-attempt-3.json`.
**La revisión manual no aprueba el candidato:** el primer turno de presupuesto
asumió base total sin evidencia y el último refinamiento ofreció museos después
de excluirlos. La aserción anterior de presupuesto era demasiado amplia porque
aceptaba cualquier pregunta con “grupo” o “total”; se reforzó para exigir base
nula y pregunta por persona. También se exige ausencia de sugerencias excluidas.
No se rebajaron las comprobaciones. Ver `live-evaluation-review.json`.

San Juan devolvió cero lugares, coherente con cero filas aprobadas de ese municipio
en esta instantánea; no se promovieron registros pendientes para llenar resultados.
Además se etiquetó el origen de las distancias: centro municipal frente a ubicación
real, conservando el origen de un punto de referencia cuando corresponde.

La corrección exige evidencia explícita antes de aceptar una base presupuestaria
del modelo; una base previamente confirmada en sesión se conserva si el nuevo turno
solo cambia el importe. La respuesta sin resultados bajo techo ahora permite
ampliar o cambiar requisitos sin volver a sugerir categorías rechazadas. Pasan
**126 pruebas locales**, revisión web y empaquetado, incluida reproducción del
presupuesto mal clasificado y las sugerencias posteriores a exclusiones.

El acumulado es16 generaciones,16 conteos,46836 tokens de entrada y4417 de salida
en generaciones. Estimación por tokens: **US$0.0550035**, no factura. El ledger
reserva **US$0.0901305 de US$0.50**; no hay llamada pendiente ni incierta.
Quedan cuatro generaciones bajo el límite original de20. El ledger no se reinicia.

Para la siguiente entrada oculta usar **`tools/fe/verify-observed-failures.command`**.
Solo ejecuta dos comprobaciones de los escenarios ya autorizados: presupuesto
ambiguo y exclusión de museos. Esta última reconstruye un contexto sintético firmado
con las restricciones y conversación pública del tercer turno del informe anterior.
El resultado se guarda en `live-regression-evaluation.json` y no sobrescribe la
pasada completa. Esto comprueba OpenAI real con DB/auth/contexto simulados, sin
presentarlo como E2E. El lanzador original rechaza otra pasada completa tras esta
base concluida para evitar repetir consumo innecesario. No se ha desplegado TEST.


## Verificación específica: conteo incierto y congelación conservada

La ejecución específica finalizó a las20:41:05.425 UTC sin validar ninguna de las
dos correcciones. `budget-clarification` recibió HTTP503 del manejador local,
`temporarily_unavailable`, y el guardia reportó
`evaluation_token_count_uncertain`. `family-roof-refinement` no se ejecutó.
Se preserva el informe en `live-regression-evaluation-attempt-1.json`.

La generación nueva no se alcanzó: permanecen16 generaciones. El contador de
solicitudes de conteo pasó a17 y `pending=count`; el proceso terminó y no existe
archivo de bloqueo. El guardia intentó llamar al conteo, pero no conservó respuesta
HTTP, request ID ni el error original. No es posible confirmar transmisión o
terminación en OpenAI. El nombre de error solo identifica el bloque de conteo;
no demuestra DNS, TLS, clave inválida ni fallo del modelo. También puede representar
una respuesta recibida que no pudo interpretarse. Los93ms no establecen la causa.

El salto exacto de US$0.30 corresponde al hold local que el código crea antes del
conteo:400000 tokens por US$0.75/millón. No demuestra un cargo. El ledger conserva
**US$0.3901305**, con US$0.1098695 restantes bajo el tope, y permanece congelado.
La estimación de generaciones conocidas sigue en **US$0.0550035**. No se liberó la
reserva, no se reinició el registro y no se repitió la solicitud incierta. El hash
del ledger antes/después del diagnóstico es
`9a84613ffedb332d9b17473c30282374dabd72c0e2a72be43beacd6bc150bc9f`.

Se corrigió la pérdida de diagnósticos para futuras ejecuciones: únicamente etapa,
estado HTTP, request ID con formato permitido y tipos/códigos de error enumerados,
sin mensajes crudos, cuerpos, cabeceras de petición ni secretos. El lanzador ahora
comprueba la congelación antes de pedir una clave. Su comprobación local terminó
con código3 sin prompt, red ni escritura del ledger. Pasan **129 pruebas offline**,
incluidas distinción entre rechazo de transporte y HTTP ilegible, protección de
secretos y conservación de la congelación tras reiniciar. No se hicieron llamadas
OpenAI ni despliegues durante este diagnóstico.

Siguiente paso seguro: examinar evidencia de solicitud/auditoría de solo lectura en
el proyecto OpenAI existente, alrededor de20:41:05 UTC del1/noviembre, antes de
proponer resolver la incertidumbre. No se obtuvo request ID local que permita
vinculación inequívoca; la ausencia de un registro visible por sí sola no prueba
que no hubo transmisión. Si no existe evidencia concluyente, mantener reserva y
bloqueo. **No solicitar otro intento ni volver a abrir el lanzador ahora.**
Diagnóstico estructurado: `evidence/live-count-failure-diagnosis.json`.
