// Golden tests de la calculadora. Casos verificados a mano (cuenta en el comentario).
import { test, eq, near, truthy, okv, isErr } from './mini.js';
import * as C from '../calc.js';

test('calc · 5 mg / 1 mL, 1 mg → 0,2 mL = 20 UI = 1000 mcg', () => {
  const conc = okv(C.concentracion(5, 1)); near(conc, 5);
  const ml = okv(C.mlDesdeCantidad({ amount: 1, unit: 'mg' }, conc)); near(ml, 0.2);
  near(C.uiU100DesdeMl(ml), 20); near(C.mcgDesdeMl(ml, conc), 1000);
});

test('calc · 10 mg / 3 mL no da redondo: 1 mg → 0,3 mL = 30 UI', () => {
  const conc = okv(C.concentracion(10, 3)); near(conc, 10 / 3);
  const ml = okv(C.mlDesdeCantidad({ amount: 1, unit: 'mg' }, conc)); near(ml, 0.3);
  near(C.uiU100DesdeMl(ml), 30);
  eq(C.fmtMg(conc), '3,3333'); eq(C.fmtMl(ml), '0,30'); eq(C.fmtUi(30), '30,0');
});

test('calc · 0,1 mg / 1 mL, 20 mcg → 0,2 mL = 20 UI', () => {
  const conc = okv(C.concentracion(0.1, 1));
  const ml = okv(C.mlDesdeCantidad({ amount: 20, unit: 'mcg' }, conc)); near(ml, 0.2);
  near(C.uiU100DesdeMl(ml), 20);
});

test('calc · 40 mg / 4 mL, 15 UI → 0,15 mL = 1500 mcg', () => {
  const conc = okv(C.concentracion(40, 4)); near(conc, 10);
  const ml = okv(C.mlDesdeCantidad({ amount: 15, unit: 'UI_U100' }, conc)); near(ml, 0.15);
  near(okv(C.mcgDesdeUi(15, conc)), 1500);
});

test('calc · µL: 50 µL = 0,05 mL = 5 UI', () => {
  const ml = okv(C.mlDesdeCantidad({ amount: 50, unit: 'uL' }, 5)); near(ml, 0.05); near(C.uiU100DesdeMl(ml), 5);
});

test('calc · puff: 1,25 mg/mL × 0,1 mL/puff = 125 mcg/puff; 4 puff = 0,4 mL = 500 mcg', () => {
  near(okv(C.mcgPorPuff(1.25, 0.1)), 125);
  const ml = okv(C.mlDesdeCantidad({ amount: 4, unit: 'puff' }, 1.25, { mlPorPuff: 0.1 })); near(ml, 0.4);
  near(C.mcgDesdeMl(ml, 1.25), 500);
  near(okv(C.puffsDesdeMl(0.4, 0.1)), 4);
});

test('calc · ida y vuelta mL ↔ UI ↔ mcg', () => {
  for (const conc of [0.1, 1, 2.5, 10 / 3, 23.333, 20]) {
    for (const ml of [0.01, 0.07, 0.15, 0.333, 1]) {
      const ui = C.uiU100DesdeMl(ml);
      near(C.mlDesdeUi(ui), ml, 'ml↔ui');
      const mcg = okv(C.mcgDesdeUi(ui, conc));
      near(okv(C.mlDesdeCantidad({ amount: mcg, unit: 'mcg' }, conc)), ml, `mcg→ml conc=${conc}`);
    }
  }
});

test('calc · volumen 0, negativo, NaN → error, nunca número', () => {
  isErr(C.concentracion(5, 0)); isErr(C.concentracion(5, -1)); isErr(C.concentracion('abc', 1));
  isErr(C.concentracion(0, 1)); isErr(C.concentracion(5, NaN)); isErr(C.concentracion(5, ''));
  isErr(C.mlDesdeCantidad({ amount: 0, unit: 'mg' }, 5));
  isErr(C.mlDesdeCantidad({ amount: -1, unit: 'mg' }, 5));
  isErr(C.mlDesdeCantidad({ amount: '1e', unit: 'mg' }, 5));
});

test('calc · coma decimal aceptada', () => {
  near(okv(C.concentracion('2,5', '1')), 2.5); near(C.aNumero(' 0,15 '), 0.15);
});

test('calc · unidades incompatibles → error', () => {
  isErr(C.mlDesdeCantidad({ amount: 1, unit: 'mg' }, null), 'masa sin concentración');
  isErr(C.mlDesdeCantidad({ amount: 1, unit: 'puff' }, 5), 'puff sin mL/puff');
  isErr(C.mlDesdeCantidad({ amount: 1, unit: 'gramo' }, 5), 'unidad desconocida');
});

test('calc · capacidad de jeringa 0,3 / 0,5 / 1 mL', () => {
  const vial = { mgPorVial: 5, volumenTotalMl: 1, concentracionMgMl: 5 };
  const r = (amount, j) => okv(C.calcularDosis({ cantidad: { amount, unit: 'UI_U100' }, vial, jeringa: j }));
  eq(r(30, 'u100_03').avisos.length, 0, '30 UI en 0,3');
  truthy(r(31, 'u100_03').avisos[0].includes('capacidad'), '31 UI en 0,3');
  eq(r(50, 'u100_05').avisos.length, 0, '50 UI en 0,5');
  truthy(r(51, 'u100_05').avisos.length, '51 UI en 0,5');
  eq(r(100, 'u100_1').avisos.length, 0, '100 UI en 1');
  truthy(r(101, 'u100_1').avisos.length, '101 UI en 1');
});

test('calc · aviso por debajo de 1 UI', () => {
  const v = okv(C.calcularDosis({ cantidad: { amount: 1, unit: 'mcg' }, vial: { mgPorVial: 5, volumenTotalMl: 1, concentracionMgMl: 5 } }));
  truthy(v.avisos.some((a) => a.includes('1 UI')));
});

test('calc · la cuenta visible está completa', () => {
  const v = okv(C.calcularDosis({ cantidad: { amount: 1, unit: 'mg' }, vial: { mgPorVial: 5, volumenTotalMl: 1, concentracionMgMl: 5 } }));
  eq(v.cuenta, '5 mg ÷ 1,00 mL = 5 mg/mL → 1 mg → 20,0 UI = 0,20 mL = 1000 mcg');
});

test('calc · vial sin reconstituir → error', () => {
  isErr(C.calcularDosis({ cantidad: { amount: 1, unit: 'mg' }, vial: { mgPorVial: 5 } }));
});

test('calc · stock restante y sobregiro', () => {
  const vial = { volumenTotalMl: 2, concentracionMgMl: 5 };
  const s = okv(C.stockRestante(vial, [{ mlEfectivo: 0.2 }, { mlEfectivo: 0.2 }]));
  near(s.mL, 1.6); near(s.mg, 8); eq(s.administracionesAprox, 8); eq(s.sobregiro, false);
  const s2 = okv(C.stockRestante(vial, [{ mlEfectivo: 1.5 }, { mlEfectivo: 0.6 }]));
  eq(s2.mL, 0); eq(s2.sobregiro, true);
  isErr(C.stockRestante({ volumenTotalMl: 0, concentracionMgMl: 5 }, []));
});
