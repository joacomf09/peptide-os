// calc.js — calculadora pura (sin DOM). Es el código de mayor consecuencia de la app.
// Reglas: nunca devuelve un número inválido; devuelve {ok:false, error} en su lugar.
// No redondea valores: el redondeo es solo de presentación (fmt*).

import { UNIDADES, JERINGAS } from './engine.js';

const ok = (value) => ({ ok: true, value });
const err = (error) => ({ ok: false, error });

export function aNumero(x) {
  if (typeof x === 'number') return x;
  if (typeof x !== 'string') return NaN;
  const s = x.trim().replace(',', '.');
  if (s === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}

function positivo(x, nombre) {
  const n = aNumero(x);
  if (!Number.isFinite(n)) return err(`${nombre}: no es un número válido`);
  if (n <= 0) return err(`${nombre}: tiene que ser mayor que 0`);
  return ok(n);
}

export function concentracion(mgPorVial, volumenTotalMl) {
  const m = positivo(mgPorVial, 'mg por vial'); if (!m.ok) return m;
  const v = positivo(volumenTotalMl, 'volumen total (mL)'); if (!v.ok) return v;
  return ok(m.value / v.value);
}

export function sumarSolventes(solventes) {
  if (!Array.isArray(solventes) || solventes.length === 0) return err('falta al menos un solvente');
  let total = 0;
  for (const s of solventes) {
    const r = positivo(s?.mL, `solvente ${s?.tipo ?? '?'} (mL)`);
    if (!r.ok) return r;
    total += r.value;
  }
  return ok(total);
}

// cantidad → mL de solución a extraer.
export function mlDesdeCantidad(cantidad, concentracionMgMl, opts = {}) {
  const u = UNIDADES[cantidad?.unit];
  if (!u) return err(`unidad desconocida: ${cantidad?.unit}`);
  const a = positivo(cantidad.amount, 'cantidad'); if (!a.ok) return a;
  if (u.tipo === 'volumen') return ok(a.value * u.factorMl);
  if (u.tipo === 'masa') {
    const c = positivo(concentracionMgMl, 'concentración (mg/mL)');
    if (!c.ok) return err('unidad de masa sin concentración: el vial no está reconstituido');
    return ok((a.value * u.factorMg) / c.value);
  }
  if (u.tipo === 'puff') {
    const p = positivo(opts.mlPorPuff, 'mL por puff');
    if (!p.ok) return err('unidad puff sin mL por puff: cargalo en la reconstitución del vial');
    return ok(a.value * p.value);
  }
  return err('unidades incompatibles');
}

export const uiU100DesdeMl = (mL) => mL * 100;
export const mlDesdeUi = (ui) => ui / 100;
export const mcgDesdeMl = (mL, concentracionMgMl) => mL * concentracionMgMl * 1000;

export function mcgDesdeUi(ui, concentracionMgMl) {
  const u = aNumero(ui), c = aNumero(concentracionMgMl);
  if (!Number.isFinite(u) || u < 0) return err('UI inválidas');
  const cc = positivo(c, 'concentración (mg/mL)'); if (!cc.ok) return cc;
  return ok(mcgDesdeMl(mlDesdeUi(u), cc.value));
}

export function puffsDesdeMl(mL, mlPorPuff) {
  const p = positivo(mlPorPuff, 'mL por puff'); if (!p.ok) return p;
  const v = aNumero(mL);
  if (!Number.isFinite(v) || v < 0) return err('mL inválidos');
  return ok(v / p.value);
}

export function mcgPorPuff(concentracionMgMl, mlPorPuff) {
  const c = positivo(concentracionMgMl, 'concentración (mg/mL)'); if (!c.ok) return c;
  const p = positivo(mlPorPuff, 'mL por puff'); if (!p.ok) return p;
  return ok(c.value * p.value * 1000);
}

// Cálculo completo de una administración + cuenta visible.
// vial: { mgPorVial, volumenTotalMl, concentracionMgMl, mlPorPuff? }
export function calcularDosis({ cantidad, vial, jeringa }) {
  if (!vial) return err('elegí un vial');
  const c = positivo(vial.concentracionMgMl, 'concentración (mg/mL)');
  if (!c.ok) return err('el vial no está reconstituido');
  const ml = mlDesdeCantidad(cantidad, c.value, { mlPorPuff: vial.mlPorPuff });
  if (!ml.ok) return ml;
  const mL = ml.value;
  const ui = uiU100DesdeMl(mL);
  const mcg = mcgDesdeMl(mL, c.value);
  const avisos = [];
  const jer = jeringa ? JERINGAS[jeringa] : null;
  if (jer && mL > jer.capacidadMl + 1e-12) avisos.push(`supera la capacidad de la jeringa (${fmtMl(jer.capacidadMl)} mL)`);
  if (cantidad.unit !== 'puff' && ui < 1) avisos.push('menos de 1 UI: por debajo de la graduación de la jeringa');
  const puffs = vial.mlPorPuff ? mL / vial.mlPorPuff : null;

  const partes = [];
  if (Number.isFinite(aNumero(vial.mgPorVial)) && Number.isFinite(aNumero(vial.volumenTotalMl))) {
    partes.push(`${fmtMg(vial.mgPorVial)} mg ÷ ${fmtMl(vial.volumenTotalMl)} mL = ${fmtMg(c.value)} mg/mL`);
  } else {
    partes.push(`${fmtMg(c.value)} mg/mL`);
  }
  const u = UNIDADES[cantidad.unit];
  const entrada = `${fmtMg(aNumero(cantidad.amount))} ${u.label}`;
  let cadena = `${fmtUi(ui)} UI = ${fmtMl(mL)} mL = ${fmtMcg(mcg)} mcg`;
  if (puffs != null) cadena = `${fmtUi(puffs)} puff × ${fmtMl3(vial.mlPorPuff)} mL = ` + cadena;
  const cuenta = `${partes[0]} → ${entrada} → ${cadena}`;

  return ok({ mL, ui, mcg, puffs, concentracionMgMl: c.value, avisos, cuenta });
}

// vial: { volumenTotalMl, concentracionMgMl }, doses: [{ mlEfectivo }] (solo válidas)
export function stockRestante(vial, doses, mlPorDosis) {
  const total = aNumero(vial?.volumenTotalMl);
  const conc = aNumero(vial?.concentracionMgMl);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(conc) || conc <= 0) return err('vial sin reconstituir');
  let usado = 0;
  for (const d of doses || []) {
    const m = aNumero(d.mlEfectivo);
    if (Number.isFinite(m) && m > 0) usado += m;
  }
  const restanteMl = total - usado;
  const mlRef = Number.isFinite(aNumero(mlPorDosis)) && aNumero(mlPorDosis) > 0
    ? aNumero(mlPorDosis)
    : (doses?.length ? usado / doses.length : null);
  return ok({
    mL: Math.max(0, restanteMl),
    mg: Math.max(0, restanteMl) * conc,
    usadoMl: usado,
    administracionesAprox: mlRef ? Math.floor(Math.max(0, restanteMl) / mlRef + 1e-9) : null,
    sobregiro: restanteMl < -1e-9, // se registró más volumen del que tenía el vial
    fraccion: Math.max(0, restanteMl) / total,
  });
}

// ── Presentación ─────────────────────────────────────────────
const trim = (s) => s.replace(/\.?0+$/, '');
const coma = (s) => s.replace('.', ',');
export const fmtMl = (n) => coma(Number(n).toFixed(2));
export const fmtMl3 = (n) => coma(trim(Number(n).toFixed(3)));
export const fmtUi = (n) => coma(Number(n).toFixed(1));
export const fmtMg = (n) => coma(trim(Number(n).toFixed(4)));
export const fmtMcg = (n) => coma(trim(Number(n).toFixed(1)));
