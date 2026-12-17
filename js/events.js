// events.js — tipos de evento, validación, factories y upcasting.
// El log es append-only: nada se edita ni se borra; las correcciones son eventos nuevos.
// Las cifras derivadas se calculan AQUÍ (en la factory) y quedan congeladas en el payload.

import { VIAS, UNIDADES, SOLVENTES, MOTIVOS_DESCARTE, SEVERIDADES, ESTADOS_COMPUESTO, sitiosDeVia } from './engine.js';
import { concentracion, sumarSolventes, calcularDosis, aNumero } from './calc.js';

// Versión vigente de cada tipo. Subirla obliga a agregar un upcaster + test.
export const TYPES = {
  COMPOUND_DEFINE: 1, COMPOUND_UPDATE: 1,
  VIAL_ADD: 1, VIAL_RECONSTITUTE: 1, VIAL_CORRECT: 1, VIAL_DISCARD: 1,
  PROTOCOL: 1, PROTOCOL_END: 1,
  CYCLE_START: 1, CYCLE_END: 1, CYCLE_CORRECT: 1,
  DOSE: 1, DOSE_VOID: 1,
  REACTION: 1, LAB: 1, NOTE: 1, SETTINGS: 1,
};

// upcasters[type][v] = fn(evento v) → evento v+1. Hoy todo es v1: no hay upcasters.
export const UPCASTERS = {};

export function upcast(ev) {
  let e = ev;
  const target = TYPES[e.type];
  if (!target) return e; // tipo desconocido: el reducer lo reporta
  let guard = 0;
  while ((e.v ?? 1) < target && guard++ < 50) {
    const fn = UPCASTERS[e.type]?.[e.v ?? 1];
    if (!fn) throw new Error(`falta upcaster ${e.type} v${e.v ?? 1}`);
    e = fn(e);
  }
  return e;
}

// ── Utilidades ───────────────────────────────────────────────
export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  (globalThis.crypto?.getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => (b[i] = Math.random() * 256 | 0)));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ISO con offset local: 2026-11-25T09:15:00+01:00
export function isoLocal(d = new Date()) {
  const p = (n) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(Math.trunc(off / 60))}:${p(off % 60)}`;
}

export function fechaLocal(d = new Date()) { return isoLocal(d).slice(0, 10); }

export function sumarDias(yyyyMmDd, dias) {
  const [y, m, d] = yyyyMmDd.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const esIso = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
const noVacio = (s) => typeof s === 'string' && s.trim() !== '';

// ── Validación ──────────────────────────────────────────────
// Ficha del compuesto: todo texto/plan lo carga el usuario (src implícito: "usuario").
// plan: { onDias, onDiasMax?, pausaDias }  — se congela en CYCLE_START al arrancar.
export function validarPlan(plan) {
  if (plan == null) return [];
  const e = [];
  if (!(aNumero(plan.onDias) > 0)) e.push('ficha.plan.onDias');
  if (plan.onDiasMax != null && !(aNumero(plan.onDiasMax) >= aNumero(plan.onDias))) e.push('ficha.plan.onDiasMax');
  if (!(aNumero(plan.pausaDias) >= 0)) e.push('ficha.plan.pausaDias');
  if (plan.pausaMinDias != null && !(aNumero(plan.pausaMinDias) >= 0 && aNumero(plan.pausaMinDias) <= aNumero(plan.pausaDias))) e.push('ficha.plan.pausaMinDias');
  return e;
}
function validarFicha(f) {
  if (f == null) return [];
  if (typeof f !== 'object') return ['ficha'];
  const e = validarPlan(f.plan);
  if (f.sitiosHabituales != null && !Array.isArray(f.sitiosHabituales)) e.push('ficha.sitiosHabituales');
  if (f.noCombinarCon != null && !Array.isArray(f.noCombinarCon)) e.push('ficha.noCombinarCon');
  return e;
}

// Protocolo: cómo se administra un compuesto. Lo define el usuario.
//  modo 'fijo': diasSemana [0=dom..6=sáb] + horario 'HH:MM'
//  modo 'demanda': sin agenda; maxPorSemana opcional (la app avisa si se supera)
//  tramos: [{nombre, desdeSemana, cantidad:{amount,unit}}] — semana 1 = primera semana del
//  ciclo ON en curso (o de effectiveFrom si el compuesto no usa ciclos). Escalada = varios tramos.
export function validarProtocolo(p) {
  const e = [];
  if (!['fijo', 'demanda'].includes(p.modo)) e.push('modo');
  if (p.modo === 'fijo') {
    if (!Array.isArray(p.diasSemana) || !p.diasSemana.length || p.diasSemana.some((d) => !(Number.isInteger(d) && d >= 0 && d <= 6))) e.push('diasSemana');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.horario || '')) e.push('horario');
  }
  if (p.maxPorSemana != null && !(aNumero(p.maxPorSemana) > 0)) e.push('maxPorSemana');
  if (!Array.isArray(p.tramos) || !p.tramos.length) e.push('tramos');
  else {
    p.tramos.forEach((t, i) => {
      if (!(Number.isInteger(t.desdeSemana) && t.desdeSemana >= 1)) e.push(`tramos[${i}].desdeSemana`);
      if (!(aNumero(t.cantidad?.amount) > 0 && UNIDADES[t.cantidad?.unit])) e.push(`tramos[${i}].cantidad`);
    });
    if (p.tramos[0]?.desdeSemana !== 1) e.push('tramos[0] tiene que empezar en la semana 1');
    for (let i = 1; i < p.tramos.length; i++) if (!(p.tramos[i].desdeSemana > p.tramos[i - 1].desdeSemana)) e.push('tramos fuera de orden');
  }
  return e;
}

// Devuelve [] si es válido, o una lista de errores legibles.
const V = {
  COMPOUND_DEFINE: (p) => [
    !noVacio(p.compoundId) && 'compoundId', !noVacio(p.nombre) && 'nombre',
    !VIAS[p.via] && 'via', !/^#[0-9a-f]{6}$/i.test(p.color || '') && 'color',
    p.estado != null && !ESTADOS_COMPUESTO[p.estado] && 'estado', p.tags != null && !Array.isArray(p.tags) && 'tags',
    ...validarFicha(p.ficha),
  ],
  COMPOUND_UPDATE: (p) => [
    p.estado !== undefined && !ESTADOS_COMPUESTO[p.estado] && 'estado', p.tags !== undefined && !Array.isArray(p.tags) && 'tags',
    !noVacio(p.compoundId) && 'compoundId', p.via !== undefined && !VIAS[p.via] && 'via',
    p.color !== undefined && !/^#[0-9a-f]{6}$/i.test(p.color || '') && 'color',
    ...validarFicha(p.ficha),
  ],
  VIAL_ADD: (p) => [
    !noVacio(p.vialId) && 'vialId', !noVacio(p.compoundId) && 'compoundId',
    !(aNumero(p.mgPorVial) > 0) && 'mgPorVial', !['freezer', 'heladera', 'ambiente'].includes(p.ubicacion) && 'ubicacion',
    p.vencimiento && !esFecha(p.vencimiento) && 'vencimiento',
  ],
  VIAL_RECONSTITUTE: (p) => [
    !noVacio(p.vialId) && 'vialId',
    (!Array.isArray(p.solventes) || !p.solventes.length || p.solventes.some((s) => !SOLVENTES[s.tipo] || !(s.mL > 0))) && 'solventes',
    !(p.volumenTotalMl > 0) && 'volumenTotalMl', !(p.concentracionMgMl > 0) && 'concentracionMgMl',
    !esFecha(p.fecha) && 'fecha', !esFecha(p.fechaDescarte) && 'fechaDescarte',
    p.mlPorPuff != null && !(p.mlPorPuff > 0) && 'mlPorPuff',
  ],
  VIAL_CORRECT: (p) => [
    !noVacio(p.vialId) && 'vialId', !noVacio(p.motivo) && 'motivo',
    (!p.campos || typeof p.campos !== 'object' || !Object.keys(p.campos).length) && 'campos',
  ],
  VIAL_DISCARD: (p) => [!noVacio(p.vialId) && 'vialId', !MOTIVOS_DESCARTE[p.motivo] && 'motivo'],
  PROTOCOL: (p) => [
    !noVacio(p.protocolId) && 'protocolId', !noVacio(p.compoundId) && 'compoundId', !esFecha(p.effectiveFrom) && 'effectiveFrom',
    ...validarProtocolo(p),
  ],
  PROTOCOL_END: (p) => [!noVacio(p.protocolId) && 'protocolId', !esFecha(p.fecha) && 'fecha'],
  CYCLE_START: (p) => [
    !noVacio(p.cycleId) && 'cycleId', !(Array.isArray(p.compoundIds) && p.compoundIds.length) && 'compoundIds',
    !['on', 'pausa'].includes(p.tipo) && 'tipo', !esFecha(p.fecha) && 'fecha',
    p.plan != null && validarPlan(p.plan).length > 0 && 'plan',
  ],
  CYCLE_END: (p) => [!noVacio(p.cycleId) && 'cycleId', !esFecha(p.fecha) && 'fecha'],
  CYCLE_CORRECT: (p) => [!noVacio(p.cycleId) && 'cycleId', !esFecha(p.fecha) && 'fecha'],
  DOSE: (p) => [
    !noVacio(p.doseId) && 'doseId', !noVacio(p.vialId) && 'vialId',
    !(aNumero(p.cantidad?.amount) > 0 && UNIDADES[p.cantidad?.unit]) && 'cantidad',
    !(p.mlEfectivo > 0) && 'mlEfectivo', !(p.mcgEfectivo > 0) && 'mcgEfectivo', !(p.concentracionUsadaMgMl > 0) && 'concentracionUsadaMgMl',
    !VIAS[p.via] && 'via', p.sitio && !sitiosDeVia(p.via)[p.sitio] && 'sitio',
  ],
  DOSE_VOID: (p) => [!noVacio(p.targetEventId) && 'targetEventId', !noVacio(p.motivo) && 'motivo'],
  REACTION: (p) => [!noVacio(p.tipo) && 'tipo', !SEVERIDADES.includes(p.severidad) && 'severidad'],
  LAB: (p) => [!noVacio(p.panelId) && 'panelId', !esFecha(p.fecha) && 'fecha', !noVacio(p.marcador) && 'marcador', !Number.isFinite(aNumero(p.valor)) && 'valor'],
  NOTE: (p) => [!noVacio(p.texto) && 'texto'],
  SETTINGS: (p) => [!noVacio(p.clave) && 'clave'],
};

export function validar(ev) {
  const errs = [];
  if (!ev || typeof ev !== 'object') return ['evento vacío'];
  if (!TYPES[ev.type]) return [`tipo desconocido: ${ev.type}`];
  if (!noVacio(ev.id)) errs.push('id');
  if (!esIso(ev.ts)) errs.push('ts');
  if (!esIso(ev.createdAt)) errs.push('createdAt');
  if (!ev.payload || typeof ev.payload !== 'object') return [...errs, 'payload'];
  errs.push(...V[ev.type](ev.payload).filter(Boolean).map((c) => `payload.${c}`));
  return errs;
}

// ── Factories ───────────────────────────────────────────────
export function crearEvento(type, payload, { ts, now = new Date() } = {}) {
  const ev = { id: uuid(), v: TYPES[type], type, ts: ts || isoLocal(now), createdAt: isoLocal(now), payload };
  const errs = validar(ev);
  if (errs.length) throw new Error(`${type} inválido: ${errs.join(', ')}`);
  return ev;
}

export function normalizarFicha(f = {}) {
  const n = (x) => (x === '' || x == null ? null : aNumero(x));
  const plan = f.plan && (f.plan.onDias !== '' && f.plan.onDias != null)
    ? { onDias: n(f.plan.onDias), onDiasMax: n(f.plan.onDiasMax), pausaDias: n(f.plan.pausaDias) ?? 0, pausaMinDias: n(f.plan.pausaMinDias), repetir: f.plan.repetir !== false }
    : null;
  return {
    plan,
    reconstitucion: f.reconstitucion || '',
    precaucionesReconst: f.precaucionesReconst || '',
    precaucionesUso: f.precaucionesUso || '',
    sitiosHabituales: Array.isArray(f.sitiosHabituales) ? f.sitiosHabituales : [],
    alertas: f.alertas || '',                 // avisos rojos que la ficha muestra siempre
    noCombinarCon: Array.isArray(f.noCombinarCon) ? f.noCombinarCon : [], // compoundIds: no el mismo día
    fuente: f.fuente || '', // de dónde sacó el usuario estos datos (doc, médico...)
  };
}

export function definirCompuesto({ nombre, via, color, codigoProveedor = '', notas = '', ficha, estado = 'activo', tags = [], compoundId }, opts) {
  return crearEvento('COMPOUND_DEFINE', {
    compoundId: compoundId || uuid(), nombre: nombre?.trim(), via, color, codigoProveedor, notas, estado, tags, ficha: normalizarFicha(ficha),
  }, opts);
}

// Normaliza y valida un protocolo. Cierra implícitamente el anterior del mismo compuesto
// (el reducer usa el último vigente por effectiveFrom).
export function definirProtocolo(compoundId, { modo, diasSemana = [], horario = '', maxPorSemana = null, tramos, effectiveFrom, notas = '' }, opts) {
  const tr = (tramos || []).map((t) => ({
    nombre: (t.nombre || '').trim(), desdeSemana: Math.trunc(aNumero(t.desdeSemana)),
    cantidad: { amount: aNumero(t.cantidad?.amount), unit: t.cantidad?.unit },
  }));
  return crearEvento('PROTOCOL', {
    protocolId: uuid(), compoundId, modo, effectiveFrom,
    diasSemana: modo === 'fijo' ? [...new Set(diasSemana.map(Number))].sort() : [],
    horario: modo === 'fijo' ? horario : '',
    maxPorSemana: maxPorSemana === '' || maxPorSemana == null ? null : aNumero(maxPorSemana),
    tramos: tr, notas,
  }, opts);
}

export function cerrarProtocolo(protocolId, { fecha, motivo = '' }, opts) {
  return crearEvento('PROTOCOL_END', { protocolId, fecha, motivo }, opts);
}

export function actualizarCompuesto(compoundId, campos, opts) {
  return crearEvento('COMPOUND_UPDATE', { compoundId, ...campos }, opts);
}

export function agregarVial({ compoundId, mgPorVial, lote = '', vencimiento = '', ubicacion = 'heladera' }, opts) {
  return crearEvento('VIAL_ADD', { vialId: uuid(), compoundId, mgPorVial: aNumero(mgPorVial), lote, vencimiento: vencimiento || null, ubicacion }, opts);
}

// vial: estado del reducer. Calcula y congela volumen, concentración y fecha de descarte.
export function reconstituirVial(vial, { solventes, fecha, validezDias, mlPorPuff, notas = '' }, opts) {
  if (!vial) throw new Error('vial inexistente');
  if (vial.estado !== 'sellado') throw new Error('solo se reconstituye un vial sellado');
  const sol = (solventes || []).map((s, i) => ({ tipo: s.tipo, mL: aNumero(s.mL), orden: i + 1 }));
  const tot = sumarSolventes(sol); if (!tot.ok) throw new Error(tot.error);
  const c = concentracion(vial.mgPorVial, tot.value); if (!c.ok) throw new Error(c.error);
  const dias = aNumero(validezDias);
  if (!(dias > 0)) throw new Error('validez (días) tiene que ser mayor que 0');
  const ppuff = mlPorPuff === '' || mlPorPuff == null ? null : aNumero(mlPorPuff);
  return crearEvento('VIAL_RECONSTITUTE', {
    vialId: vial.vialId, solventes: sol, volumenTotalMl: tot.value, concentracionMgMl: c.value,
    fecha, validezDias: dias, fechaDescarte: sumarDias(fecha, dias), mlPorPuff: ppuff, notas,
  }, opts);
}

// Corrige campos del vial HACIA ADELANTE. Si cambia masa o volumen, recalcula y congela
// la concentración nueva en este evento. Las dosis anteriores no se tocan.
export function corregirVial(vial, targetEventId, campos, motivo, opts) {
  if (!vial) throw new Error('vial inexistente');
  const c = { ...campos };
  for (const k of ['mgPorVial', 'volumenTotalMl', 'mlPorPuff', 'validezDias']) if (k in c) c[k] = aNumero(c[k]);
  const reconst = vial.estado !== 'sellado';
  if (reconst && ('mgPorVial' in c || 'volumenTotalMl' in c)) {
    const r = concentracion(c.mgPorVial ?? vial.mgPorVial, c.volumenTotalMl ?? vial.volumenTotalMl);
    if (!r.ok) throw new Error(r.error);
    c.concentracionMgMl = r.value;
  }
  if (reconst && ('validezDias' in c || 'fecha' in c)) {
    const f = c.fecha ?? vial.fechaReconst;
    c.fechaDescarte = sumarDias(f, c.validezDias ?? vial.validezDias);
  }
  return crearEvento('VIAL_CORRECT', { vialId: vial.vialId, targetEventId, campos: c, motivo }, opts);
}

// Abre un vial nuevo dentro del mismo compuesto/protocolo: [ingresa si hace falta] + reconstituye
// + [descarta los viales viejos]. Devuelve la lista de eventos en ese orden.
//  vialSellado: vial del reducer (estado 'sellado'), o null para ingresar uno nuevo con `mgPorVial`.
export function nuevoVial({ compoundId, vialSellado = null, mgPorVial, ubicacion = 'heladera' }, reconst, descartar = [], opts) {
  const evs = [];
  let vial = vialSellado;
  if (!vial) {
    const add = agregarVial({ compoundId, mgPorVial, ubicacion }, opts);
    evs.push(add);
    vial = { vialId: add.payload.vialId, mgPorVial: add.payload.mgPorVial, estado: 'sellado' };
  }
  evs.push(reconstituirVial(vial, reconst, opts));
  for (const d of descartar) evs.push(descartarVial(d.vialId, d.motivo, d.notas || '', opts));
  return evs;
}

export function descartarVial(vialId, motivo, notas = '', opts) {
  return crearEvento('VIAL_DISCARD', { vialId, motivo, notas }, opts);
}

// Congela mL, mcg y concentración usada en el momento del registro.
export function registrarDosis(vial, { cantidad, via, sitio = null, jeringa = null, notas = '' }, opts) {
  if (!vial) throw new Error('elegí un vial');
  if (vial.estado !== 'en_uso') throw new Error('el vial no está en uso');
  const r = calcularDosis({ cantidad: { amount: aNumero(cantidad.amount), unit: cantidad.unit }, vial, jeringa });
  if (!r.ok) throw new Error(r.error);
  return crearEvento('DOSE', {
    doseId: uuid(), vialId: vial.vialId, compoundId: vial.compoundId,
    cantidad: { amount: aNumero(cantidad.amount), unit: cantidad.unit },
    mlEfectivo: r.value.mL, mcgEfectivo: r.value.mcg, concentracionUsadaMgMl: r.value.concentracionMgMl,
    via, sitio, jeringa, cuenta: r.value.cuenta, notas,
  }, opts);
}

export function anularDosis(targetEventId, motivo, opts) {
  return crearEvento('DOSE_VOID', { targetEventId, motivo: motivo?.trim() }, opts);
}

// Arranca un ciclo ON. Congela el plan vigente del compuesto: cambiar la ficha después
// no reescribe ciclos ya empezados.
export function iniciarCiclo(compuesto, { fecha, notas = '' }, opts) {
  if (!compuesto) throw new Error('compuesto inexistente');
  return crearEvento('CYCLE_START', {
    cycleId: uuid(), compoundIds: [compuesto.compoundId], tipo: 'on', fecha,
    plan: compuesto.ficha?.plan ?? null, notas,
  }, opts);
}

export function cerrarCiclo(cycleId, { fecha, motivo = '' }, opts) {
  return crearEvento('CYCLE_END', { cycleId, fecha, motivo }, opts);
}

// ── Import ──────────────────────────────────────────────────
// Merge por `id`: deduplica. Los nuevos se ordenan por createdAt (momento del registro,
// preserva el orden causal: una corrección siempre se registró después de lo que corrige)
// y después por seq de origen. storage.js les asigna seq local nuevo en ese orden.
export function planImport(existentes, entrantes) {
  const ids = new Set(existentes.map((e) => e.id));
  const nuevos = [], duplicados = [], invalidos = [];
  for (const raw of entrantes || []) {
    let e;
    try { e = upcast(raw); } catch (err) { invalidos.push({ ev: raw, errs: [err.message] }); continue; }
    const errs = validar(e);
    if (errs.length) { invalidos.push({ ev: raw, errs }); continue; }
    if (ids.has(e.id)) { duplicados.push(e); continue; }
    ids.add(e.id);
    nuevos.push(e);
  }
  nuevos.sort((a, b) => (Date.parse(a.createdAt) - Date.parse(b.createdAt)) || (a.seq ?? 0) - (b.seq ?? 0));
  const resumen = {};
  for (const e of nuevos) resumen[e.type] = (resumen[e.type] || 0) + 1;
  return { nuevos: nuevos.map(({ seq, ...rest }) => rest), duplicados, invalidos, resumen };
}

// Corrige la fecha de inicio de un ciclo real (p. ej. "en realidad empecé el 9 de noviembre").
export function corregirInicioCiclo(cycleId, { fecha, motivo = '' }, opts) {
  return crearEvento('CYCLE_CORRECT', { cycleId, fecha, motivo }, opts);
}

// Pausa YA: si el ciclo vigente es virtual (estimado o automático), primero lo materializa
// con un CYCLE_START real en su fecha, y después lo cierra hoy. Devuelve la lista de eventos.
export function pausarCiclo(ciclo, hoy) {
  if (!ciclo) throw new Error('no hay ciclo en curso');
  const evs = [];
  let id = ciclo.cycleId;
  if (ciclo.virtual) {
    const st = crearEvento('CYCLE_START', { cycleId: uuid(), compoundIds: ciclo.compoundIds, tipo: 'on', fecha: ciclo.fecha, plan: ciclo.plan, notas: ciclo.estimado ? 'inicio estimado' : 'ciclo automático' });
    evs.push(st);
    id = st.payload.cycleId;
  }
  evs.push(crearEvento('CYCLE_END', { cycleId: id, fecha: hoy, motivo: 'pausa adelantada' }));
  return evs;
}

// ⏹ Detener: si está en ON, cierra el ciclo hoy; el compuesto pasa a 'detenido' y no se reinicia.
export function detenerCompuesto(compoundId, estado, hoy) {
  const evs = [];
  if (estado?.fase === 'on' && estado.ciclo && estado.plan) evs.push(...pausarCiclo(estado.ciclo, hoy));
  evs.push(crearEvento('COMPOUND_UPDATE', { compoundId, estado: 'detenido' }));
  return evs;
}

// "Terminé el vial / paro el ciclo": último día de aplicación → la pausa arranca al día siguiente.
// reiniciar:false = al terminar el descanso NO arranca solo otro ciclo (queda "Ya podés empezar").
// Si el ciclo es virtual, primero lo materializa. Opcionalmente marca viales como agotados.
export function finalizarCiclo(ciclo, { ultimoDia, reiniciar = false, vialesAgotados = [], motivo = 'paro el ciclo' }) {
  if (!ciclo) throw new Error('no hay ciclo en curso');
  if (!esFecha(ultimoDia)) throw new Error('último día inválido');
  if (ultimoDia < ciclo.fecha) throw new Error('el último día no puede ser anterior al inicio del ciclo');
  const evs = [];
  let id = ciclo.cycleId;
  if (ciclo.virtual) {
    const st = crearEvento('CYCLE_START', { cycleId: uuid(), compoundIds: ciclo.compoundIds, tipo: 'on', fecha: ciclo.fecha, plan: ciclo.plan, notas: ciclo.estimado ? 'inicio estimado' : 'ciclo automático' });
    evs.push(st);
    id = st.payload.cycleId;
  }
  evs.push(crearEvento('CYCLE_END', { cycleId: id, fecha: sumarDias(ultimoDia, 1), motivo, reiniciar }));
  for (const vialId of vialesAgotados) evs.push(crearEvento('VIAL_DISCARD', { vialId, motivo: 'agotado', notas: `último día ${ultimoDia}` }));
  return evs;
}

// Cambio de estado coherente: pasar a detenido/freezer/archivado con un ciclo ON abierto lo cierra
// hoy (último día = ayer si hoy ya no aplica, acá: hoy) sin reinicio. Devuelve la lista de eventos.
export function cambiarEstado(compoundId, nuevo, estadoCicloActual, hoy) {
  const evs = [];
  const corta = ['detenido', 'freezer', 'archivado'].includes(nuevo);
  if (corta && estadoCicloActual?.fase === 'on' && estadoCicloActual.ciclo && estadoCicloActual.plan) {
    evs.push(...finalizarCiclo(estadoCicloActual.ciclo, { ultimoDia: hoy, reiniciar: false, motivo: `estado ${nuevo}` }));
  }
  evs.push(crearEvento('COMPOUND_UPDATE', { compoundId, estado: nuevo }));
  return evs;
}
