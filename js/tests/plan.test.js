import { test, eq, truthy } from './mini.js';
import * as E from '../events.js';
import { replay } from '../reducer.js';
import * as P from '../plan.js';

// Plan de prueba (no es una recomendación: son números arbitrarios para la aritmética de fechas).
const FICHA = { plan: { onDias: 21, onDiasMax: 28, pausaDias: 14 } };

function setup({ conVial = false, fin = null } = {}) {
  const log = []; let seq = 0;
  const push = (e) => { log.push({ ...e, seq: ++seq }); return e; };
  const S = () => replay(log);
  const comp = push(E.definirCompuesto({ nombre: 'C', via: 'sc', color: '#123456', ficha: FICHA }));
  const cid = comp.payload.compoundId;
  const ciclo = push(E.iniciarCiclo(S().compuestos[cid], { fecha: '2026-11-01' }));
  if (fin) push(E.cerrarCiclo(ciclo.payload.cycleId, { fecha: fin }));
  if (conVial) {
    const vid = push(E.agregarVial({ compoundId: cid, mgPorVial: 5 })).payload.vialId;
    push(E.reconstituirVial(S().viales[vid], { solventes: [{ tipo: 'bac', mL: 2 }], fecha: '2026-12-01', validezDias: 60 }));
  }
  return { log, push, S, cid, ciclo };
}

test('plan · fases ON → ventana → pausa → pausa terminada', () => {
  const { S, cid } = setup();
  const e = (d) => P.estadoCiclo(S(), cid, d);
  eq(e('2026-10-31').fase, 'futuro');
  eq(e('2026-11-01').fase, 'on'); eq(e('2026-11-01').dia, 1);
  eq(e('2026-11-21').enVentana, false, 'día 21');
  eq(e('2026-11-22').enVentana, true, 'día 22 = mínimo cumplido');
  eq(e('2026-11-28').dia, 28); eq(e('2026-11-28').restantes, 1);
  eq(e('2026-11-29').fase, 'pausa'); eq(e('2026-11-29').diaPausa, 1);
  eq(e('2026-12-12').diaPausa, 14); eq(e('2026-12-12').restantes, 1);
  eq(e('2026-12-13').fase, 'pausa_terminada');
});

test('plan · CYCLE_END anticipado adelanta la pausa', () => {
  const { S, cid } = setup({ fin: '2026-11-25' });
  eq(P.estadoCiclo(S(), cid, '2026-11-24').fase, 'on');
  eq(P.estadoCiclo(S(), cid, '2026-11-25').fase, 'pausa');
  eq(P.estadoCiclo(S(), cid, '2026-12-09').fase, 'pausa_terminada');
});

test('plan · el plan queda congelado en el ciclo', () => {
  const { S, push, cid } = setup();
  push(E.actualizarCompuesto(cid, { ficha: { plan: { onDias: 7, onDiasMax: null, pausaDias: 7 } } }));
  eq(P.estadoCiclo(S(), cid, '2026-11-20').fase, 'on', 'sigue con el plan viejo');
  eq(S().compuestos[cid].ficha.plan.onDias, 7);
});

test('plan · alertas: pausa mañana, fin de pausa + preparar vial, pausa terminada', () => {
  const { S } = setup();
  const tipos = (d) => P.alertas(S(), d).map((a) => a.tipo);
  truthy(tipos('2026-11-28').includes('pausa_manana'));
  truthy(tipos('2026-11-23').includes('ventana_pausa'));
  const a = P.alertas(S(), '2026-12-12').find((x) => x.tipo === 'fin_pausa_manana');
  truthy(a && a.texto.includes('prepará el vial'), 'sin vial → preparar');
  truthy(tipos('2026-12-13').includes('pausa_terminada'));
  truthy(tipos('2026-11-05').includes('sin_vial'), 'ON sin vial = rojo');
});

test('plan · con vial listo no pide prepararlo', () => {
  const { S } = setup({ conVial: true });
  const a = P.alertas(S(), '2026-12-12').find((x) => x.tipo === 'fin_pausa_manana');
  truthy(a && !a.texto.includes('prepará'));
});

test('plan · .ics con 4 hitos y fechas correctas', () => {
  const { S, cid } = setup();
  const st = S();
  const ciclo = P.ciclosDe(st, cid)[0];
  const ics = P.icsCiclo(st.compuestos[cid], ciclo, new Date('2026-11-01T10:00:00Z'));
  eq((ics.match(/BEGIN:VEVENT/g) || []).length, 4);
  truthy(ics.includes('DTSTART:20261122T090000'), 'mínimo cumplido');
  truthy(ics.includes('DTSTART:20261128T200000'), 'mañana pausa');
  truthy(ics.includes('DTSTART:20261212T200000'), 'mañana termina pausa');
  truthy(ics.includes('DTSTART:20261213T090000'), 'terminó pausa');
  truthy(ics.includes('\r\n'));
});

test('plan · resumen anual', () => {
  const { S, cid } = setup();
  eq(P.resumenAnual(S(), cid, 2026).ciclos, 1);
  eq(P.resumenAnual(S(), cid, 2025).ciclos, 0);
});
