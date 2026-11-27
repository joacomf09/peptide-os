import { test, eq, near, truthy, throws, okv } from './mini.js';
import * as E from '../events.js';
import { replay } from '../reducer.js';

// Construye un log con seq incremental, como lo haría storage.js.
function logBuilder() {
  const log = [];
  let seq = 0;
  const S = () => replay(log);
  const push = (ev) => { log.push({ ...ev, seq: ++seq }); return ev; };
  return { log, S, push };
}

function escenarioBase() {
  const b = logBuilder();
  const comp = b.push(E.definirCompuesto({ nombre: 'Compuesto A', via: 'sc', color: '#00ffa3' }));
  const cid = comp.payload.compoundId;
  const add = b.push(E.agregarVial({ compoundId: cid, mgPorVial: 5, ubicacion: 'heladera' }));
  const vid = add.payload.vialId;
  const rec = b.push(E.reconstituirVial(b.S().viales[vid], { solventes: [{ tipo: 'bac', mL: 1 }], fecha: '2026-11-20', validezDias: 28 }));
  return { ...b, cid, vid, add, rec };
}

test('reducer · alta compuesto → vial → reconstitución congela cifras', () => {
  const { S, vid, rec } = escenarioBase();
  near(rec.payload.concentracionMgMl, 5); near(rec.payload.volumenTotalMl, 1);
  eq(rec.payload.fechaDescarte, '2026-12-18');
  const v = S().viales[vid];
  eq(v.estado, 'en_uso'); near(v.stock.value.mL, 1); eq(S().errores.length, 0);
});

test('reducer · solventes múltiples en orden', () => {
  const b = logBuilder();
  const cid = b.push(E.definirCompuesto({ nombre: 'X', via: 'sc', color: '#112233' })).payload.compoundId;
  const vid = b.push(E.agregarVial({ compoundId: cid, mgPorVial: 40 })).payload.vialId;
  const r = b.push(E.reconstituirVial(b.S().viales[vid], { solventes: [{ tipo: 'acetica', mL: 0.1 }, { tipo: 'bac', mL: 3.9 }], fecha: '2026-11-20', validezDias: 28 }));
  near(r.payload.volumenTotalMl, 4); near(r.payload.concentracionMgMl, 10);
  eq(r.payload.solventes[1].orden, 2);
});

test('reducer · dosis + anulación: la anulada queda fuera del stock', () => {
  const { S, push, vid } = escenarioBase();
  const d1 = push(E.registrarDosis(S().viales[vid], { cantidad: { amount: 1, unit: 'mg' }, via: 'sc', sitio: 'abd_inf_izq' }));
  const d2 = push(E.registrarDosis(S().viales[vid], { cantidad: { amount: 20, unit: 'UI_U100' }, via: 'sc', sitio: 'abd_inf_der' }));
  near(S().viales[vid].stock.value.mL, 0.6);
  push(E.anularDosis(d2.id, 'cargada dos veces'));
  const st = S();
  near(st.viales[vid].stock.value.mL, 0.8);
  truthy(st.anulados.has(d2.id)); eq(st.dosis[d2.payload.doseId].anulada, true);
  eq(st.dosis[d1.payload.doseId].anulada, false);
  eq(st.sitiosUso.sc.abd_inf_der, undefined, 'sitio de dosis anulada no cuenta');
  truthy(st.sitiosUso.sc.abd_inf_izq);
});

test('reducer · VIAL_CORRECT cambia hacia adelante; dosis previas conservan sus cifras', () => {
  const { S, push, vid, rec } = escenarioBase();
  const d1 = push(E.registrarDosis(S().viales[vid], { cantidad: { amount: 20, unit: 'UI_U100' }, via: 'sc' }));
  near(d1.payload.mcgEfectivo, 1000);
  const corr = push(E.corregirVial(S().viales[vid], rec.id, { volumenTotalMl: 2 }, 'eran 2 mL'));
  near(corr.payload.campos.concentracionMgMl, 2.5);
  const d2 = push(E.registrarDosis(S().viales[vid], { cantidad: { amount: 20, unit: 'UI_U100' }, via: 'sc' }));
  near(d2.payload.mcgEfectivo, 500);
  const st = S();
  near(st.dosis[d1.payload.doseId].mcgEfectivo, 1000, 'historia intacta');
  near(st.viales[vid].concentracionMgMl, 2.5);
  near(st.viales[vid].stock.value.mL, 1.6);
});

test('reducer · DOSE_VOID sobre algo que no es DOSE → error, no anula', () => {
  const { S, push, add } = escenarioBase();
  push(E.anularDosis(add.id, 'x'));
  const st = S();
  eq(st.anulados.size, 0); truthy(st.errores.some((e) => e.msg.includes('no DOSE')));
});

test('reducer · replay por seq, no por ts', () => {
  const b = logBuilder();
  const c = E.definirCompuesto({ nombre: 'A', via: 'sc', color: '#000000' }, { ts: '2026-12-01T10:00:00+01:00' });
  b.push(c);
  b.push(E.agregarVial({ compoundId: c.payload.compoundId, mgPorVial: 1 }, { ts: '2020-01-01T10:00:00+01:00' }));
  eq(b.S().errores.length, 0); eq(Object.keys(b.S().viales).length, 1);
});

test('reducer · id duplicado se ignora; evento inválido no rompe', () => {
  const { log, S } = escenarioBase();
  log.push({ ...log[0], seq: 99 });
  log.push({ id: 'x', seq: 100, type: 'DOSE', v: 1, ts: 'no', createdAt: 'no', payload: {} });
  log.push({ id: 'y', seq: 101, type: 'INVENTADO', v: 1, payload: {} });
  const st = S();
  eq(Object.keys(st.compuestos).length, 1); eq(st.errores.length, 3);
});

test('factories · rechazan operaciones imposibles', () => {
  const { S, vid } = escenarioBase();
  throws(() => E.reconstituirVial(S().viales[vid], { solventes: [{ tipo: 'bac', mL: 1 }], fecha: '2026-11-20', validezDias: 28 }), 'reconstituir 2 veces');
  throws(() => E.reconstituirVial({ estado: 'sellado', mgPorVial: 5, vialId: 'v' }, { solventes: [{ tipo: 'bac', mL: 0 }], fecha: '2026-11-20', validezDias: 28 }), 'volumen 0');
  throws(() => E.registrarDosis({ estado: 'sellado' }, { cantidad: { amount: 1, unit: 'mg' }, via: 'sc' }), 'dosis en vial sellado');
  throws(() => E.definirCompuesto({ nombre: '', via: 'sc', color: '#000000' }), 'nombre vacío');
  throws(() => E.definirCompuesto({ nombre: 'A', via: 'sc', color: '#000000', ficha: { plan: { onDias: 28, onDiasMax: 21, pausaDias: 14 } } }), 'max < min');
});

test('reducer · descarte saca el vial de uso', () => {
  const { S, push, vid } = escenarioBase();
  push(E.descartarVial(vid, 'no_identificable'));
  eq(S().viales[vid].estado, 'descartado');
  throws(() => E.registrarDosis(S().viales[vid], { cantidad: { amount: 1, unit: 'mg' }, via: 'sc' }));
});

test('upcast · cada tipo vivo en v1 pasa intacto', () => {
  for (const type of Object.keys(E.TYPES)) {
    const ev = { id: 'a', v: 1, type, ts: '2026-11-25T09:00:00+01:00', createdAt: '2026-11-25T09:00:00+01:00', payload: { k: 1 } };
    eq(JSON.stringify(E.upcast(ev)), JSON.stringify(ev), type);
  }
});

test('upcast · mecanismo: aplica upcasters en cadena y falla si falta uno', () => {
  E.TYPES.__TEST = 3;
  E.UPCASTERS.__TEST = { 1: (e) => ({ ...e, v: 2, payload: { ...e.payload, b: 2 } }), 2: (e) => ({ ...e, v: 3, payload: { ...e.payload, c: 3 } }) };
  try {
    const r = E.upcast({ type: '__TEST', v: 1, payload: { a: 1 } });
    eq(r.v, 3); eq(r.payload.c, 3); eq(r.payload.a, 1);
    delete E.UPCASTERS.__TEST[2];
    throws(() => E.upcast({ type: '__TEST', v: 1, payload: {} }));
  } finally { delete E.TYPES.__TEST; delete E.UPCASTERS.__TEST; }
});

test('import · merge por id deduplica y reporta inválidos', () => {
  const { log } = escenarioBase();
  const extra = E.crearEvento('NOTE', { texto: 'hola', tags: [] });
  const r = E.planImport(log, [...log, { ...extra, seq: 7 }, { id: 'z', type: 'NOTE', payload: {} }]);
  eq(r.nuevos.length, 1); eq(r.duplicados.length, log.length); eq(r.invalidos.length, 1);
  eq(r.nuevos[0].seq, undefined, 'seq se reasigna localmente');
  eq(r.resumen.NOTE, 1);
});

test('export → borrar → import = estado idéntico', () => {
  const { log, S, push, vid } = escenarioBase();
  push(E.registrarDosis(S().viales[vid], { cantidad: { amount: 1, unit: 'mg' }, via: 'sc', sitio: 'flanco_izq' }));
  const antes = S();
  const exportado = JSON.parse(JSON.stringify(log));
  const plan = E.planImport([], exportado);
  const reimport = plan.nuevos.map((e, i) => ({ ...e, seq: i + 1 }));
  const despues = replay(reimport);
  const firma = (st) => JSON.stringify({ c: st.compuestos, v: st.viales, d: st.dosis, s: st.sitiosUso });
  eq(firma(despues), firma(antes));
});
