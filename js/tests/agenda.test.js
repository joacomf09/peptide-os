import { test, eq, near, truthy, throws } from './mini.js';
import * as E from '../events.js';
import { replay } from '../reducer.js';
import * as A from '../agenda.js';

// Números arbitrarios de prueba: solo validan la aritmética de agenda.
function base() {
  const log = []; let seq = 0;
  const push = (...evs) => { for (const e of evs) log.push({ ...e, seq: ++seq }); return evs[0]; };
  const S = () => replay(log);
  return { log, push, S };
}

function compuesto(b, nombre, extra = {}) {
  return b.push(E.definirCompuesto({ nombre, via: 'sc', color: '#123456', ...extra })).payload.compoundId;
}

test('agenda · lunesDe y diaSemana', () => {
  eq(A.diaSemana('2026-11-23'), 1); eq(A.diaSemana('2026-11-29'), 0);
  eq(A.lunesDe('2026-11-29'), '2026-11-23'); eq(A.lunesDe('2026-11-23'), '2026-11-23'); eq(A.lunesDe('2026-11-25'), '2026-11-23');
});

test('agenda · protocolo validado: modo, días, horario, tramos ordenados', () => {
  throws(() => E.definirProtocolo('x', { modo: 'fijo', diasSemana: [], horario: '08:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  throws(() => E.definirProtocolo('x', { modo: 'fijo', diasSemana: [1], horario: '8:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  throws(() => E.definirProtocolo('x', { modo: 'fijo', diasSemana: [1], horario: '08:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 2, cantidad: { amount: 1, unit: 'mg' } }] }));
  throws(() => E.definirProtocolo('x', { modo: 'fijo', diasSemana: [1], horario: '08:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }, { desdeSemana: 1, cantidad: { amount: 2, unit: 'mg' } }] }));
  const ok = E.definirProtocolo('x', { modo: 'demanda', maxPorSemana: '2', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] });
  eq(ok.payload.maxPorSemana, 2);
});

test('agenda · escalada por tramos sin ciclos (semana desde effectiveFrom)', () => {
  const b = base();
  const id = compuesto(b, 'A');
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [1, 2, 3, 4, 5], horario: '07:30', effectiveFrom: '2026-11-02', tramos: [
    { nombre: 'Arranque', desdeSemana: 1, cantidad: { amount: 100, unit: 'mcg' } },
    { nombre: 'Media', desdeSemana: 3, cantidad: { amount: 200, unit: 'mcg' } },
    { nombre: 'Plena', desdeSemana: 5, cantidad: { amount: 300, unit: 'mcg' } },
  ] }));
  const at = (f) => A.dosisProgramadas(b.S(), f);
  eq(at('2026-11-01').length, 0, 'antes de effectiveFrom');
  eq(at('2026-11-02')[0].tramo, 'Arranque'); eq(at('2026-11-02')[0].semana, 1);
  eq(at('2026-11-07').length, 0, 'sábado no');
  eq(at('2026-11-16')[0].tramo, 'Media');
  eq(at('2026-11-30')[0].cantidad.amount, 300);
});

test('agenda · con ciclos solo dosifica en ON; la semana arranca con el ciclo', () => {
  const b = base();
  const id = b.push(E.definirCompuesto({ nombre: 'B', via: 'sc', color: '#123456', ficha: { plan: { onDias: 14, pausaDias: 7 } } })).payload.compoundId;
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [0, 1, 2, 3, 4, 5, 6], horario: '09:00', effectiveFrom: '2026-01-01', tramos: [
    { nombre: 'Arranque', desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }, { nombre: 'Principal', desdeSemana: 2, cantidad: { amount: 2, unit: 'mg' } } ] }));
  truthy(A.dosisProgramadas(b.S(), '2026-11-02').length === 1, 'sin ciclo registrado: ciclo estimado desde el protocolo');
  b.push(E.iniciarCiclo(b.S().compuestos[id], { fecha: '2026-11-02' }));
  eq(A.dosisProgramadas(b.S(), '2026-11-02')[0].tramo, 'Arranque');
  eq(A.dosisProgramadas(b.S(), '2026-11-09')[0].tramo, 'Principal');
  eq(A.dosisProgramadas(b.S(), '2026-11-16').length, 0, 'día 15 = pausa');
});

test('agenda · estado freezer/archivado sale de la agenda', () => {
  const b = base();
  const id = compuesto(b, 'C');
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [3], horario: '22:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 10, unit: 'UI_U100' } }] }));
  eq(A.dosisProgramadas(b.S(), '2026-11-25').length, 1);
  b.push(E.actualizarCompuesto(id, { estado: 'freezer' }));
  eq(A.dosisProgramadas(b.S(), '2026-11-25').length, 0);
});

test('agenda · el protocolo nuevo reemplaza al anterior desde su effectiveFrom', () => {
  const b = base();
  const id = compuesto(b, 'D');
  const t = (a) => [{ desdeSemana: 1, cantidad: { amount: a, unit: 'mg' } }];
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [2], horario: '09:00', effectiveFrom: '2026-11-01', tramos: t(0.5) }));
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [2], horario: '09:00', effectiveFrom: '2026-11-20', tramos: t(1) }));
  eq(A.dosisProgramadas(b.S(), '2026-11-17')[0].cantidad.amount, 0.5);
  eq(A.dosisProgramadas(b.S(), '2026-11-24')[0].cantidad.amount, 1);
});

test('agenda · marca hecha cuando hay dosis registrada ese día', () => {
  const b = base();
  const id = compuesto(b, 'E');
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [3], horario: '09:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 20, unit: 'UI_U100' } }] }));
  const vid = b.push(E.agregarVial({ compoundId: id, mgPorVial: 5 })).payload.vialId;
  b.push(E.reconstituirVial(b.S().viales[vid], { solventes: [{ tipo: 'bac', mL: 1 }], fecha: '2026-11-20', validezDias: 28 }));
  eq(A.dosisProgramadas(b.S(), '2026-11-25')[0].hecha, false);
  b.push(E.registrarDosis(b.S().viales[vid], { cantidad: { amount: 20, unit: 'UI_U100' }, via: 'sc' }, { ts: '2026-11-25T09:05:00+01:00' }));
  eq(A.dosisProgramadas(b.S(), '2026-11-25')[0].hecha, true);
});

test('agenda · a demanda: usos de la semana y máximo', () => {
  const b = base();
  const id = compuesto(b, 'F');
  b.push(E.definirProtocolo(id, { modo: 'demanda', maxPorSemana: 2, effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  const vid = b.push(E.agregarVial({ compoundId: id, mgPorVial: 10 })).payload.vialId;
  b.push(E.reconstituirVial(b.S().viales[vid], { solventes: [{ tipo: 'bac', mL: 2 }], fecha: '2026-11-20', validezDias: 28 }));
  const dose = (ts) => b.push(E.registrarDosis(b.S().viales[vid], { cantidad: { amount: 1, unit: 'mg' }, via: 'sc' }, { ts }));
  dose('2026-11-23T20:00:00+01:00');
  eq(A.aDemanda(b.S(), '2026-11-25')[0].usos, 1);
  dose('2026-11-25T20:00:00+01:00');
  eq(A.aDemanda(b.S(), '2026-11-26')[0].agotado, true);
  eq(A.aDemanda(b.S(), '2026-11-30')[0].usos, 0, 'semana nueva');
  eq(A.dosisProgramadas(b.S(), '2026-11-25').length, 0, 'a demanda no entra en lo programado');
});

test('agenda · regla no combinar: simétrica, registrada y programada', () => {
  const b = base();
  const x = compuesto(b, 'X');
  const y = b.push(E.definirCompuesto({ nombre: 'Y', via: 'sc', color: '#654321', ficha: { noCombinarCon: [x] } })).payload.compoundId;
  b.push(E.definirProtocolo(x, { modo: 'fijo', diasSemana: [1, 3, 5], horario: '22:00', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 10, unit: 'UI_U100' } }] }));
  eq(A.incompatibles(b.S(), x)[0], y, 'simétrica');
  const c = A.conflictos(b.S(), y, '2026-11-25', { soloRegistradas: false });
  eq(c.length, 1); eq(c[0].tipo, 'programada');
  eq(A.conflictos(b.S(), y, '2026-11-25').length, 0, 'solo registradas: nada todavía');
  eq(A.conflictos(b.S(), y, '2026-11-26', { soloRegistradas: false }).length, 0, 'jueves X no toca');
});

test('agenda · proyección de stock en mg y en UI', () => {
  const b = base();
  const id = compuesto(b, 'G');
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [1, 2, 3, 4, 5], horario: '08:30', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 1, unit: 'mg' } }] }));
  for (let i = 0; i < 3; i++) b.push(E.agregarVial({ compoundId: id, mgPorVial: 10 }));
  const p = A.proyeccionStock(b.S(), id, '2026-11-25');
  near(p.mgDisponible, 30); near(p.mgSemana, 5); near(p.semanas, 6); eq(p.fechaAgotamiento, '2027-01-06');
  // misma pauta expresada en UI: necesita la concentración de un vial reconstituido
  const b2 = base();
  const id2 = compuesto(b2, 'H');
  b2.push(E.definirProtocolo(id2, { modo: 'fijo', diasSemana: [1, 3, 5], horario: '08:30', effectiveFrom: '2026-11-01', tramos: [{ desdeSemana: 1, cantidad: { amount: 20, unit: 'UI_U100' } }] }));
  const vid = b2.push(E.agregarVial({ compoundId: id2, mgPorVial: 10 })).payload.vialId;
  b2.push(E.agregarVial({ compoundId: id2, mgPorVial: 10 }));
  truthy(A.proyeccionStock(b2.S(), id2, '2026-11-25').motivo, 'sin vial reconstituido no puede');
  b2.push(E.reconstituirVial(b2.S().viales[vid], { solventes: [{ tipo: 'bac', mL: 2 }], fecha: '2026-11-20', validezDias: 28 }));
  const p2 = A.proyeccionStock(b2.S(), id2, '2026-11-25');
  near(p2.mgSemana, 3, '20 UI = 0,2 mL × 5 mg/mL = 1 mg × 3'); near(p2.mgDisponible, 20); near(p2.semanas, 20 / 3);
});

test('agenda · respaldo: sin respaldo con datos = rojo; días desde el último', () => {
  const b = base();
  compuesto(b, 'Z');
  eq(A.estadoRespaldo(b.S(), '2026-11-27').nivel, 'rojo');
  b.push(E.crearEvento('SETTINGS', { clave: 'ultimoRespaldo', valor: '2026-11-22T10:00:00+01:00' }));
  eq(A.estadoRespaldo(b.S(), '2026-11-27').dias, 5); eq(A.estadoRespaldo(b.S(), '2026-11-27').nivel, 'ambar');
  eq(A.estadoRespaldo(b.S(), '2026-11-23').nivel, 'ok');
});

test('agenda · avisos de fase: aparecen 3 días, "visto" los oculta, mover inicio a hoy', async () => {
  const P = await import('../plan.js');
  const b = base();
  const id = b.push(E.definirCompuesto({ nombre: 'D', via: 'sc', color: '#123456', ficha: { plan: { onDias: 10, pausaDias: 10 } } })).payload.compoundId;
  b.push(E.definirProtocolo(id, { modo: 'fijo', diasSemana: [0, 1, 2, 3, 4, 5, 6], horario: '22:00', effectiveFrom: '2026-11-18', tramos: [{ desdeSemana: 1, cantidad: { amount: 100, unit: 'mcg' } }] }));
  // ciclo estimado 18/11 → pausa 28/11 → nuevo ON automático 08/12
  const cambios = P.cambiosDeFase(b.S(), '2026-11-27', '2026-12-09').map((c) => `${c.tipo}@${c.fecha}`);
  eq(cambios.join(','), 'inicio_pausa@2026-11-28,inicio_on@2026-12-08');
  const av = A.avisosDeFase(b.S(), '2026-12-09');
  eq(av.length, 1); truthy(av[0].texto.includes('ayer')); eq(av[0].acciones[0].a, 'dia1-hoy');
  eq(A.avisosDeFase(b.S(), '2026-12-12').length, 0, 'después de 3 días ya no');
  b.push(E.crearEvento('SETTINGS', { clave: 'avisosVistos', valor: [av[0].key] }));
  eq(A.avisosDeFase(b.S(), '2026-12-09').length, 0, 'visto');
  // mover el día 1 a hoy: el ciclo automático se materializa con fecha nueva
  b.push(E.crearEvento('SETTINGS', { clave: 'avisosVistos', valor: [] }));
  b.push(E.crearEvento('CYCLE_START', { cycleId: 'c1', compoundIds: [id], tipo: 'on', fecha: '2026-12-09', plan: { onDias: 10, pausaDias: 10 } }));
  eq(P.estadoCiclo(b.S(), id, '2026-12-09').dia, 1);
  eq(P.estadoCiclo(b.S(), id, '2026-12-08').fase, 'futuro', 'antes del primer ciclo real: próximo');
});

test('agenda · correr el inicio a mañana: hoy figura como próximo', async () => {
  const P = await import('../plan.js');
  const b = base();
  const id = b.push(E.definirCompuesto({ nombre: 'M', via: 'sc', color: '#123456', ficha: { plan: { onDias: 10, pausaDias: 10 } } })).payload.compoundId;
  const c = b.push(E.iniciarCiclo(b.S().compuestos[id], { fecha: '2026-11-18' }));
  b.push(E.crearEvento('CYCLE_START', { cycleId: 'auto-real', compoundIds: [id], tipo: 'on', fecha: '2026-12-10', plan: { onDias: 10, pausaDias: 10 } }));
  const e = P.estadoCiclo(b.S(), id, '2026-12-09');
  eq(e.fase, 'futuro', 'no inventa un ciclo automático si hay uno real programado'); eq(e.empiezaEn, 1);
  eq(P.estadoCiclo(b.S(), id, '2026-12-10').dia, 1);
  const { n } = P.icsCambiosDeFase(b.S(), '2026-12-09', 30, new Date('2026-12-09T10:00:00Z'));
  eq(n, 3, 'ON 10/12, pausa 20/12 y nuevo ON 30/12');
  void c;
});
