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

test('plan · fases ON → ventana → pausa → nuevo ON automático', () => {
  const { S, cid } = setup();
  const e = (d) => P.estadoCiclo(S(), cid, d);
  eq(e('2026-10-31').fase, 'futuro');
  eq(e('2026-11-01').fase, 'on'); eq(e('2026-11-01').dia, 1);
  eq(e('2026-11-21').enVentana, false, 'día 21');
  eq(e('2026-11-22').enVentana, true, 'día 22 = mínimo cumplido');
  eq(e('2026-11-28').dia, 28); eq(e('2026-11-28').restantes, 1);
  eq(e('2026-11-29').fase, 'pausa'); eq(e('2026-11-29').diaPausa, 1);
  eq(e('2026-12-12').diaPausa, 14); eq(e('2026-12-12').restantes, 1);
  eq(e('2026-12-13').fase, 'on', 'rollover'); eq(e('2026-12-13').dia, 1); eq(e('2026-12-13').auto, true);
  eq(e('2027-01-24').fase, 'on', 'tercer ciclo: 13/12 + 42'); eq(e('2027-01-24').dia, 1);
  eq(e('2026-11-15').fase, 'on', 'fechas pasadas siguen calculando el ciclo de entonces');
});

test('plan · sin rollover si el compuesto no está activo', () => {
  const { S, push, cid } = setup();
  push(E.actualizarCompuesto(cid, { estado: 'pendiente' }));
  eq(P.estadoCiclo(S(), cid, '2026-12-13').fase, 'pausa_terminada');
});

test('plan · ciclo virtual estimado desde el primer protocolo', () => {
  const log = []; let seq = 0;
  const push = (e) => { log.push({ ...e, seq: ++seq }); return e; };
  const S = () => replay(log);
  const cid = push(E.definirCompuesto({ nombre: 'V', via: 'sc', color: '#123456', ficha: FICHA })).payload.compoundId;
  eq(P.estadoCiclo(S(), cid, '2026-11-20').fase, 'sin_ciclo', 'sin protocolo no hay ciclo');
  push(E.definirProtocolo(cid, { modo: 'fijo', diasSemana: [1], horario: '09:00', effectiveFrom: '2026-11-09', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  const e = P.estadoCiclo(S(), cid, '2026-11-30');
  eq(e.fase, 'on'); eq(e.dia, 22); eq(e.estimado, true);
});

test('plan · pausar ya materializa el ciclo virtual y lo cierra hoy', () => {
  const log = []; let seq = 0;
  const push = (...evs) => { for (const e of evs) log.push({ ...e, seq: ++seq }); };
  const S = () => replay(log);
  const comp = E.definirCompuesto({ nombre: 'W', via: 'sc', color: '#123456', ficha: FICHA });
  push(comp);
  const cid = comp.payload.compoundId;
  push(E.definirProtocolo(cid, { modo: 'fijo', diasSemana: [1], horario: '09:00', effectiveFrom: '2026-11-09', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  const e = P.estadoCiclo(S(), cid, '2026-11-30');
  push(...E.pausarCiclo(e.ciclo, '2026-11-30'));
  const p = P.estadoCiclo(S(), cid, '2026-11-30');
  eq(p.fase, 'pausa'); eq(p.restantes, 14); eq(p.virtual, false);
  eq(P.estadoCiclo(S(), cid, '2026-12-14').fase, 'on', 'vuelve solo después de la pausa');
  eq(S().errores.length, 0);
});

test('plan · corregir inicio de un ciclo real', () => {
  const { S, push, cid, ciclo } = setup();
  push(E.corregirInicioCiclo(ciclo.payload.cycleId, { fecha: '2026-10-20' }));
  eq(P.estadoCiclo(S(), cid, '2026-11-01').dia, 13);
});

test('plan · CYCLE_END anticipado adelanta la pausa', () => {
  const { S, cid } = setup({ fin: '2026-11-25' });
  eq(P.estadoCiclo(S(), cid, '2026-11-24').fase, 'on');
  eq(P.estadoCiclo(S(), cid, '2026-11-25').fase, 'pausa');
  eq(P.estadoCiclo(S(), cid, '2026-12-09').fase, 'on', 'nuevo ON al terminar la pausa');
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
  truthy(tipos('2026-12-13').includes('ciclo_nuevo'));
  truthy(!tipos('2026-11-05').includes('sin_vial'), 'sin historial de viales no molesta con alertas de vial');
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

test('plan · plan sin repetición: termina y no vuelve a arrancar', () => {
  const log = []; let seq = 0;
  const push = (...evs) => { for (const e of evs) log.push({ ...e, seq: ++seq }); };
  const S = () => replay(log);
  const comp = E.definirCompuesto({ nombre: 'Una vez', via: 'sc', color: '#123456', ficha: { plan: { onDias: 10, pausaDias: 0, repetir: false } } });
  push(comp);
  const cid = comp.payload.compoundId;
  eq(S().compuestos[cid].ficha.plan.repetir, false);
  push(E.iniciarCiclo(S().compuestos[cid], { fecha: '2026-12-10' }));
  eq(P.estadoCiclo(S(), cid, '2026-12-19').fase, 'on');
  eq(P.estadoCiclo(S(), cid, '2026-12-20').fase, 'pausa_terminada');
  eq(P.estadoCiclo(S(), cid, '2027-01-30').fase, 'pausa_terminada', 'nunca reinicia');
});

test('plan · ⏹ detener: cierra el ON hoy, pasa a detenido y no reinicia', () => {
  const { S, push, cid } = setup();
  const evs = E.detenerCompuesto(cid, P.estadoCiclo(S(), cid, '2026-11-10'), '2026-11-10');
  evs.forEach((e) => push(e));
  eq(S().compuestos[cid].estado, 'detenido');
  eq(P.estadoCiclo(S(), cid, '2026-11-10').fase, 'pausa');
  eq(P.estadoCiclo(S(), cid, '2026-11-24').fase, 'pausa_terminada', 'sin rollover');
  eq(S().errores.length, 0);
});

test('plan · pendiente con protocolo futuro: aparece como próximo y arranca en su fecha', () => {
  const log = []; let seq = 0;
  const push = (e) => { log.push({ ...e, seq: ++seq }); return e; };
  const S = () => replay(log);
  const cid = push(E.definirCompuesto({ nombre: 'K', via: 'sc', color: '#123456', estado: 'pendiente', ficha: { plan: { onDias: 21, pausaDias: 28 } } })).payload.compoundId;
  push(E.definirProtocolo(cid, { modo: 'fijo', diasSemana: [0, 1, 2, 3, 4, 5, 6], horario: '09:30', effectiveFrom: '2027-02-08', tramos: [{ desdeSemana: 1, cantidad: { amount: 100, unit: 'mcg' } }] }));
  eq(P.estadoCiclo(S(), cid, '2026-11-30').fase, 'futuro');
  eq(P.estadoCiclo(S(), cid, '2027-02-08').fase, 'on');
});
