// tools/demo-datos.mjs — genera un archivo de eventos con datos FICTICIOS para pruebas y capturas.
// Uso: node tools/demo-datos.mjs [AAAA-MM-DD] > demo.json
// Las fechas se calculan a partir del día indicado (por defecto, hoy): no hay fechas fijas en el código.
// Los nombres y cantidades son inventados y no representan ninguna pauta. No importar en el perfil real.
import { definirCompuesto, definirProtocolo, iniciarCiclo, agregarVial, reconstituirVial, registrarDosis, crearEvento, sumarDias, fechaLocal } from '../js/events.js';
import { replay } from '../js/reducer.js';

const hoy = process.argv[2] || fechaLocal();
const evs = [];
const at = (f, h = '09:00') => ({ ts: `${f}T${h}:00+01:00`, now: new Date(`${f}T${h}:00+01:00`) });
const push = (...e) => { evs.push(...e); return e[0]; };
const estado = () => replay(evs);

function compuesto(nombre, plan, extra = {}) {
  const e = push(definirCompuesto({ nombre, via: 'sc', color: '#185647', ficha: { plan, fuente: 'Dato ficticio de demostración' }, ...extra }, at(sumarDias(hoy, -90))));
  return e.payload.compoundId;
}
function viales(cid, mg, n, { reconstDiasAtras = null, validez = 30, vencimientoEn = 300 } = {}) {
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(push(agregarVial({ compoundId: cid, mgPorVial: mg, lote: `DEMO-${i + 1}`, vencimiento: sumarDias(hoy, vencimientoEn), ubicacion: 'heladera' }, at(sumarDias(hoy, -80)))).payload.vialId);
  if (reconstDiasAtras != null) {
    const f = sumarDias(hoy, -reconstDiasAtras);
    push(reconstituirVial(estado().viales[ids[0]], { solventes: [{ tipo: 'bac', mL: 2 }], fecha: f, validezDias: validez }, at(f)));
  }
  return ids;
}
const fijo = (cid, dias, horario, amount, unit, desde) => push(definirProtocolo(cid, { modo: 'fijo', diasSemana: dias, horario, tramos: [{ nombre: 'Base', desdeSemana: 1, cantidad: { amount, unit } }], effectiveFrom: desde }, at(desde)));
const ciclo = (cid, desde) => push(iniciarCiclo(estado().compuestos[cid], { fecha: desde }, at(desde)));
const TODOS = [0, 1, 2, 3, 4, 5, 6];

// Alfa: en curso, diario, vial grande → la proyección supera la fecha de descarte (Revisar fechas).
const alfa = compuesto('Alfa demo', { onDias: 40, pausaDias: 20 });
fijo(alfa, TODOS, '21:00', 0.1, 'mg', sumarDias(hoy, -12));
ciclo(alfa, sumarDias(hoy, -12));
const [va] = viales(alfa, 10, 3, { reconstDiasAtras: 10, validez: 30 });
for (let d = 10; d >= 1; d--) push(registrarDosis(estado().viales[va], { cantidad: { amount: 0.1, unit: 'mg' }, via: 'sc' }, at(sumarDias(hoy, -d), '21:05')));

// Beta: en curso, lun/mié/vie, su único vial en uso tiene el descarte vencido → incidencia.
const beta = compuesto('Beta demo', { onDias: 56, pausaDias: 28 });
fijo(beta, [1, 3, 5], '08:00', 0.25, 'mg', sumarDias(hoy, -30));
ciclo(beta, sumarDias(hoy, -30));
viales(beta, 5, 1, { reconstDiasAtras: 35, validez: 28 });

// Gamma: termina su tramo de uso hoy → cambio de fase hoy; además dos horarios hoy (Alfa y Kappa).
const gamma = compuesto('Gamma demo', { onDias: 21, pausaDias: 14 });
fijo(gamma, TODOS, '10:00', 0.2, 'mg', sumarDias(hoy, -21));
ciclo(gamma, sumarDias(hoy, -21));
viales(gamma, 5, 2, { reconstDiasAtras: 15 });

const kappa = compuesto('Kappa demo', { onDias: 30, pausaDias: 30 });
fijo(kappa, TODOS, '07:30', 0.5, 'mg', sumarDias(hoy, -5));
ciclo(kappa, sumarDias(hoy, -5));
viales(kappa, 10, 2, { reconstDiasAtras: 5 });

// Delta: en descanso.
const delta = compuesto('Delta demo', { onDias: 10, pausaDias: 20 });
fijo(delta, TODOS, '22:00', 1, 'mg', sumarDias(hoy, -20));
ciclo(delta, sumarDias(hoy, -20));
viales(delta, 10, 1);

// Épsilon: pendiente con protocolo a demanda (caso de discrepancia Hoy ↔ estado).
const eps = compuesto('Épsilon demo', null, { estado: 'pendiente' });
push(definirProtocolo(eps, { modo: 'demanda', maxPorSemana: 2, tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }], effectiveFrom: sumarDias(hoy, -40) }, at(sumarDias(hoy, -40))));
viales(eps, 10, 2);

// Zeta: dosis en volumen sin vial reconstituido → existencias sin estimación.
const zeta = compuesto('Zeta demo', null);
fijo(zeta, [2, 4], '09:00', 10, 'UI_U100', sumarDias(hoy, 3));
viales(zeta, 5, 2);

// Eta: congelador. Theta: detenido y sin existencias.
compuesto('Eta demo', null, { estado: 'freezer' });
const theta = compuesto('Theta demo', null, { estado: 'detenido' });
fijo(theta, [1], '09:00', 1, 'mg', sumarDias(hoy, -60));

push(crearEvento('SETTINGS', { clave: 'ultimoRespaldo', valor: `${sumarDias(hoy, -3)}T20:00:00+01:00` }, at(sumarDias(hoy, -3))));

process.stdout.write(JSON.stringify({ app: 'peptide-os', schema: 1, appVersion: 'demo', exportedAt: new Date().toISOString(), count: evs.length, nota: 'DATOS FICTICIOS de demostración', events: evs }, null, 1));
