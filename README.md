# PEPTIDE OS

App personal para **registrar y organizar** un programa de protocolos: compuestos, viales, reconstituciones, administraciones, ciclos ON/pausa y sitios.

- **No trae datos.** La biblioteca arranca vacía. Dosis, planes y precauciones los carga el usuario y viven solo en su dispositivo (IndexedDB). Por eso el repo puede ser público.
- **No sugiere dosis.** Solo hace aritmética de conversión sobre lo que ingresa el usuario, y siempre muestra la cuenta completa.
- **Log de eventos append-only.** El estado se reconstruye con `replay(events)`. Nada se edita ni se borra.

## Abrir

- Compu: https://joacomf09.github.io/peptide-os/
- iPhone: esa URL en Safari → Compartir → Agregar a inicio.
- Los datos viven en cada dispositivo. Para pasarlos: Ajustes → Exportar en uno, Importar en el otro.

## Correr en local

```bash
python3 -m http.server 8765    # en la raíz del repo
# app:   http://localhost:8765/
# tests: http://localhost:8765/tests.html
node tools/run-tests.mjs       # los mismos tests, en Node
```

## Estructura

| Archivo | Rol |
|---|---|
| `js/engine.js` | Catálogo neutro: vías, unidades, jeringas, sitios y defaults con `src` |
| `js/calc.js` | Calculadora pura: concentración, mL ↔ UI ↔ mcg, puffs y stock |
| `js/events.js` | Tipos de evento, validación, factories (congelan cifras), upcast e import |
| `js/reducer.js` | `replay(log) → estado` |
| `js/plan.js` | Ciclos ON/pausa, alertas, resumen anual y `.ics` para el Calendario de iOS |
| `js/agenda.js` | Rutina: protocolos con tramos, a demanda, regla "no combinar", usos semanales, proyección de stock y respaldo |
| `js/storage.js` | IndexedDB (`append`, `readAll`, export e import con merge por id) |
| `js/ui.js` | Helpers de UI |
| `js/app.js` | Arranque, router y despacho de acciones. `APP_VERSION` |
| `js/views/*.js` | Una vista por archivo |
| `js/tests/*.test.js` | Golden tests de la calculadora, el reducer y los ciclos |

## Release

1. Correr `node tools/run-tests.mjs`. Tiene que dar todo en verde.
2. Subir juntos `APP_VERSION` (app.js), `version.json` y `CACHE` (sw.js).
3. Mirar `git diff --stat`, después commit y push.
