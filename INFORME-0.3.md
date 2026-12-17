# PEPTIDE OS 0.3.0 — Rediseño según la ficha (rama `rediseno-0.3`)

Versión local. **No se publicó, no se desplegó ni se fusionó con `main`.** `main` sigue en la 0.2.7, que es la que está en GitHub Pages.

## Cómo probarla en local

```bash
git checkout rediseno-0.3
python3 -m http.server 8765          # abrir http://localhost:8765/
node tools/run-tests.mjs             # pruebas unitarias (62/62)
node tools/demo-datos.mjs > demo.json   # datos FICTICIOS; importarlos en Ajustes › Importar
```

Importá `demo.json` **solo en un navegador o perfil de prueba**. Nunca en el iPhone ni en el perfil donde están tus datos reales. La app guarda los datos por navegador y por origen, así que conviene usar `localhost` en la compu.

## Cómo volver a la 0.2.7

- En el código: `git checkout main`. La rama no tocó `main`.
- En un dispositivo que ya abrió la 0.3 en local: los datos son los mismos, porque no cambió el esquema, ni las claves de IndexedDB, ni el log de eventos. Volver a la 0.2.7 no pierde nada.
- Clave nueva: `localStorage 'pep_tema'`, que guarda la preferencia de tema. Si sobra, se borra sin efectos.

## Archivos modificados

| Archivo | Cambio |
|---|---|
| `css/app.css` | Reescrito con los tokens Herbario y Nocturno, la tipografía Fraunces / DM Sans / DM Mono, la escala de 4 a 32, filas de 64 o más, botones de 50 o más y el calendario. Sin halos, degradados ni neón. |
| `index.html` | Tema aplicado antes de pintar, cabecera con los botones + y ···, pestañas con íconos SVG, safe-area y zoom habilitado. |
| `js/app.js` | Pestañas, menús + y ···, estados de carga, error y reintento, bloqueo del doble toque, posición de scroll por ruta y navegación con reemplazo. Las notas de versión pasaron a Ajustes. |
| `js/ui.js` | Hojas accesibles (foco de vuelta al origen, Escape) y nuevos componentes: `item`, `barra`, `fechaDM` e íconos. |
| `js/avisos.js` | **Nuevo.** Fuente única de avisos: agrupa por compuesto y causa y reutiliza `alertasTodas` y `avisosDeFase` sin reglas nuevas. |
| `js/views/hoy.js` | Orden según la ficha. Los días seguidos sin horarios se agrupan en una sola fila. |
| `js/views/calendario.js` | Flechas con nombre accesible, botón Hoy, filtro, marcas (un punto por entrada hasta 3, después el número), línea de cambio de fase y agenda vertical si el ancho útil es menor a 308. |
| `js/views/compuestos.js` | Vista por modalidad, filtros y ficha clave/valor. Modalidad, fase y estado van por separado. Los emojis se cambiaron por verbos. |
| `js/views/viales.js` | Una fila por grupo, código por unidad (`AL-01`), acciones al elegir una unidad y confirmaciones que repiten el código y el nombre. |
| `js/views/resumen.js` | Indicadores agrupados que abren su lista filtrada. Existencias con cero y desconocido separados, y "Revisar fechas". |
| `js/views/ajustes.js` | Tema Sistema / Claro / Oscuro, último respaldo, versión y notas. |
| `sw.js`, `version.json` | 0.3.0, caché v10 y `avisos.js` disponible sin conexión. |
| `tools/demo-datos.mjs` | **Nuevo.** Datos ficticios con fechas relativas al día que le pases. No hay fechas fijas. |

No se tocaron: `engine.js`, `calc.js`, `events.js`, `reducer.js`, `plan.js`, `agenda.js` ni `storage.js`. Los cálculos, las validaciones y las alertas son los mismos.

## Pruebas de aceptación (datos ficticios, fecha fijada en el 17/12/2026, Chromium)

| Caso | Esperado | Real | Resultado |
|---|---|---|---|
| Calendario del 17/12 | 2 marcas y una línea de fase | 2 marcas y 1 línea ("2 entradas, cambio de fase") | OK |
| Agenda de Hoy = Calendario | 2 filas | 2 | OK |
| La alerta de vial abre el vial correcto | Viales › Beta con BE-01 seleccionado | BE-01 seleccionado | OK |
| Cancelar descarte | Inventario igual; la confirmación nombra la unidad | Igual · "¿Descartar BE-01 · Beta demo?" | OK |
| El foco vuelve al cerrar la hoja | Foco en "Descartar" | "Descartar" | OK |
| Doble toque en Guardar | +1 evento | +1 | OK |
| Volver conserva filtro y fecha | Pendientes y 08/01/2027 | Pendientes y 2027-01-08 | OK |
| La proyección supera el descarte | Ambas fechas y "Revisar fechas" | Alcanza hasta el 17/03/2027, descarte el 06/01/2027 | OK |
| Cero y desconocido | Listas separadas | Sin estimación: 1 · Sin existencias: 1 | OK |
| "Todos" y Archivo | Todos excluye Archivo y lo dice | Excluye y lo indica | OK |
| El total del Resumen abre su lista | Detenidos filtrado | OK | OK |
| El tema persiste | Oscuro tras recargar | Oscuro | OK |
| Anchos 320 / 375 / 390 / 430 y horizontal, en ambos temas | Sin scroll lateral | Sin scroll lateral | OK |
| Texto al 200 % | Sin scroll lateral | Sin scroll lateral (el calendario pasa a agenda vertical) | OK |
| Objetivos táctiles | 44 px o más | Todos 44 px o más | OK |
| Errores de JavaScript | 0 | 0 | OK |
| Pruebas unitarias | 62/62 | 62/62 | OK |

Las capturas de cada pestaña en ambos temas, a 320 px y con texto al 200 %, están en `capturas-0.3.zip`.

### Pendiente (no se pudo probar acá)

- **Safari y iOS reales:** safe-area, instalación en la pantalla de inicio, el texto dinámico de iOS y el lector de pantalla VoiceOver. Hay que probarlo en el iPhone con un perfil de prueba.
- **Contraste 4,5:1:** se calculó sobre los tokens de la ficha, pero no se midió píxel por píxel en las capturas.
- **Fuentes:** vienen de Google Fonts. Sin red, la app usa las del sistema y sigue funcionando.

## Discrepancias documentadas (no se cambió ninguna regla)

1. **Compuesto pendiente en "A demanda"** (caso PT-141; en la demo, Épsilon). `aDemanda` incluye los compuestos *pendientes* con protocolo a demanda (`enAgenda`: activo o pendiente). Por eso aparecen en Hoy y en el detalle del calendario aunque el estado sea Pendiente. La fila ahora muestra "Estado: pendiente". **Decisión tuya:** ¿un pendiente debería quedar fuera de A demanda?
2. **El filtro "Todos" excluye Archivo.** Ya era así en la 0.2.7 y se mantiene. Ahora se aclara en pantalla.
3. **"Sin existencias" con vial vencido:** un vial en uso con el descarte superado no cuenta como existencia (regla de `proyeccionStock`). El texto ahora lo explica.

## Limitaciones

- El **código de unidad** (`AL-01`) se deriva del orden de ingreso y no se guarda, para no migrar el esquema. Si se ingresa un vial con fecha anterior, la numeración puede correrse. Para que el código sea fijo habría que agregar un campo al evento VIAL_ADD (cambio de esquema que queda a tu decisión).
- Algunos textos de aviso vienen de la lógica (`plan.js`), por ejemplo "hoy empieza la pausa", y todavía dicen "pausa" en vez de "descanso". No se tocaron porque son lógica.
- Las hojas de formulario heredadas (registrar dosis, protocolo, reconstituir) tienen los colores nuevos pero conservan su estructura.

## Diferencias con la 0.2.7

- Paleta, tipografía y medidas nuevas, con dos temas y la preferencia guardada.
- Cabecera con + (Registrar dosis, Ingresar viales, Nuevo compuesto, Importar) y ··· (Ajustes, Respaldar, Buscar actualización, Log).
- Hoy: semana, incidencias agrupadas, agenda, cambios de fase, A demanda y próximos días agrupados. Las notas de versión salen de Hoy.
- Las acciones de ciclo viven en la ficha del compuesto, con verbos en lugar de ⏸ ▶ ⏹.
- Viales: grupos y unidades con código, y acciones al elegir una unidad.
- Resumen: totales que se pueden tocar y existencias con dos fechas cuando corresponde.
- Accesibilidad: nombres accesibles, foco de vuelta al cerrar hojas, controles de 44 px o más, sin scroll lateral con el texto al 200 %.
