# Modelo soportado para FE — 31 de octubre de 2026

## Propuesta implementada localmente

El candidato reemplaza el valor predeterminado deprecado de GPT-4.1 mini por **`gpt-5.4-mini-2026-03-17`**, versión fijada de GPT-5.4 mini. La guía oficial lo propone expresamente como reemplazo de GPT-4.1 mini con ajuste de instrucciones. La elección conserva la función del modelo: interpretar intención y filtros, no inventar datos ni ejecutar SQL. La calidad real del cambio sigue sin comprobarse: la clave existente está enmascarada en Netlify y todavía no se hicieron llamadas.

Fuentes: [modelo](https://developers.openai.com/api/docs/models/gpt-5.4-mini) y [guía de migración](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.4).

## Alternativas revisadas

Tarifas estándar en USD por millón de tokens, verificadas en documentación oficial:

| Modelo | Entrada | Caché de entrada | Salida | Valoración para esta prueba |
|---|---:|---:|---:|---|
| GPT-5.4 mini | 0.75 | 0.075 | 4.50 | Reemplazo documentado de la familia mini anterior; candidato elegido para una evaluación controlada. |
| GPT-6 Luna | 0.10 | 0.01 | 0.50 | Alternativa actual para tareas enfocadas de alto volumen; merece comparación posterior, sin suponer equivalencia de calidad en español o negaciones. |
| GPT-5.6 Luna | 0.20 | 0.02 | 1.20 | Alternativa orientada a coste; la documentación la relaciona aproximadamente con la categoría nano anterior. |

Los tres documentan Responses, llamadas de funciones y salidas estructuradas. En las dos variantes Luna el esfuerzo predeterminado es `medium`; ambas admiten `none`. No se activaron como rutas alternativas ni se autoriza una sustitución automática si GPT-5.4 mini no está disponible. Ninguna disponibilidad de cuenta se da por comprobada.

Fuentes por fila: [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna).

## Compatibilidad implementada

- Responses API existente, sin cambio de SDK ni proveedor.
- `reasoning: {effort: "none"}` explícito para el modelo elegido: extracción breve y baja latencia, sin dar por hecho que más razonamiento mejora el resultado.
- Una función `search_catalog` forzada, esquema estricto y validación posterior por servidor; `parallel_tool_calls:false`.
- `store:false`; sin `temperature`, `top_p`, `logprobs`, herramientas integradas, streaming ni almacenamiento de conversaciones en el proveedor.
- Hasta 2,200 tokens de salida para intención y 400 para seleccionar evidencia. El límite abarca todos los tokens generados.
- Instrucciones iniciales con cuatro pasos explícitos: resolver correcciones, extraer restricciones, clasificar una aclaración decisiva y llamar la función. No se rehízo la lógica del catálogo.

La configuración `FE_OPENAI_MODEL` de TEST no se leyó porque el mecanismo disponible para listar variables fue rechazado. El código local conserva las configuraciones explícitas de un llamador, pero la evaluación fija el modelo nuevo y rechaza otros. **Antes de publicar deberá verificarse mediante una consulta restringida y no secreta que TEST no conserva una anulación antigua del modelo.** No se modificó ninguna variable real.

## Presupuesto actualizado

Se conservan cuatro conversaciones, diez turnos, veinte generaciones como máximo y el tope combinado de **USD 0.50**. Para ajustar la tarifa superior se limita cada entrada a 8,000 tokens comprobados por el endpoint oficial de conteo; la salida sigue limitada a 2,200.

El máximo teórico de veinte generaciones es USD 0.318. Contabilizar conservadoramente otra entrada completa por cada conteo añade USD 0.12: **USD 0.438**. No se aplican descuentos por caché. Antes de cada conteo se retienen USD 0.30, equivalentes a toda la ventana publicada de 400,000 tokens del modelo; una llamada incierta conserva su reserva y detiene el proceso. El guardián puede parar antes de completar los casos por esa reserva conservadora.

El registro de gasto no contiene secretos y se escribe antes de cada solicitud. Se reutiliza entre procesos para que una repetición no reinicie el límite aprobado; una solicitud previa interrumpida impide continuar sin resolver la incertidumbre. También existe un bloqueo para impedir evaluaciones simultáneas. La reserva no es una afirmación de factura ni de que el proveedor cobre el endpoint de conteo.

## Estado de autorización y acceso

Peter autorizó el consumo máximo y la publicación exclusivamente en TEST después de validar. La lectura restringida de `OPENAI_KEY` para ese sitio se realizó; devolvió `is_secret=true` y valores enmascarados en todos los contextos. No se obtuvo, imprimió ni guardó una clave. No hubo llamadas al modelo ni al contador de tokens, y no se publicó nada.

La alternativa disponible es que Peter abra `tools/fe/evaluate-private-key.command` e introduzca **la clave existente** en la entrada oculta de Terminal. El lanzador no acepta entrada no interactiva, no escribe la clave en disco ni en historial, la entrega solo al proceso hijo y redacta cualquier aparición accidental en su salida. No crea una clave o cuenta. La prueba no necesita iniciar sesión en Findixi ni claves de Supabase; sigue usando autenticación sintética y catálogo público en instantánea. La verificación autenticada real de la interfaz sigue pendiente.
