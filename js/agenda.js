// agenda.js — lógica pura de la rutina: qué toca cada día, a demanda, conflictos,
// usos semanales y proyección de stock. Sin DOM.
//
// Reglas:
//  - Un compuesto entra a la agenda si su estado es 'activo' o 'pendiente' (no freezer/archivado).
//  - Protocolo vigente en una fecha = el de effectiveFrom más reciente ≤ fecha que no esté cerrado.
//  - Si el compuesto usa ciclos (tiene plan en la ficha o ciclos registrados), solo hay dosis en fase ON; la semana se cuenta desde el inicio del ciclo.
//    Si nunca tuvo ciclos, la semana se cuenta desde effectiveFrom del protocolo.
//  - El tramo aplicable es el último con desdeSemana ≤ semana (escalada).

import { estadoCiclo, ciclosDe, alertas, diasEntre, cambiosDeFase } from './plan.js';
import { sumarDias, fechaLocal } from './events.js';
import { UNIDADES, DEFAULTS } from './engine.js';
import { aNumero } from './calc.js';

export const fechaDeTs = (ts) => fechaLocal(new Date(ts));
export const diaSemana = (fecha) => new Date(`${fecha}T12:00:00`).getDay();

// Lunes de la semana de `fecha` (semana lunes→domingo).
export function lunesDe(fecha) {
  const d = diaSemana(fecha);
  return sumarDias(fecha, d === 0 ? -6 : 1 - d);
}

const enAgenda = (c) => c && (c.estado === 'activo' || c.estado === 'pendiente');

export function protocoloVigente(S, compoundId, fecha) {
  return Object.values(S.protocolos)
    .filter((p) => p.compoundId === compoundId && p.effectiveFrom <= fecha && !(p.cerrado && p.cerrado.fecha <= fecha))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || (b.seq ?? 0) - (a.seq ?? 0))[0] || null;
}

export function protocolosDe(S, compoundId) {
  return Object.values(S.protocolos).filter((p) => p.compoundId === compoundId)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || (b.seq ?? 0) - (a.seq ?? 0));
}

// Semana (1-based) del esquema en `fecha`, o null si ese día no corresponde dosificar.
export function semanaEnCurso(S, compoundId, fecha, proto) {
  if (!proto) return null;
  // "Usa ciclos" = tiene plan ON/pausa en la ficha o ya tuvo algún ciclo.
  if (S.compuestos[compoundId]?.ficha?.plan || ciclosDe(S, compoundId).length) {
    const e = estadoCiclo(S, compoundId, fecha);
    if (e.fase !== 'on') return null;
    return Math.floor((e.dia - 1) / 7) + 1;
  }
  return Math.floor(diasEntre(proto.effectiveFrom, fecha) / 7) + 1;
}

export function tramoPara(proto, semana) {
  if (!proto || semana == null) return null;
  let t = proto.tramos[0];
  for (const x of proto.tramos) if (x.desdeSemana <= semana) t = x;
  return t;
}

export function dosisRegistradas(S, fecha) {
  return Object.values(S.dosis).filter((d) => !d.anulada && fechaDeTs(d.ts) === fecha)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

// Lo programado para una fecha (modo fijo), con marca de hecho.
export function dosisProgramadas(S, fecha) {
  const reg = dosisRegistradas(S, fecha);
  const dow = diaSemana(fecha);
  const out = [];
  for (const c of Object.values(S.compuestos)) {
    if (!enAgenda(c)) continue;
    const proto = protocoloVigente(S, c.compoundId, fecha);
    if (!proto || proto.modo !== 'fijo' || !proto.diasSemana.includes(dow)) continue;
    const semana = semanaEnCurso(S, c.compoundId, fecha, proto);
    if (semana == null) continue;
    const tramo = tramoPara(proto, semana);
    const hechas = reg.filter((d) => d.compoundId === c.compoundId);
    out.push({
      compoundId: c.compoundId, nombre: c.nombre, color: c.color, via: c.via,
      horario: proto.horario, cantidad: tramo.cantidad, tramo: tramo.nombre, semana,
      protocolId: proto.protocolId, hecha: hechas.length > 0, dosisHechas: hechas,
      conflictos: conflictos(S, c.compoundId, fecha, { soloRegistradas: false }),
    });
  }
  return out.sort((a, b) => a.horario.localeCompare(b.horario) || a.nombre.localeCompare(b.nombre));
}

// Compuestos a demanda disponibles en la fecha, con el uso de la semana.
export function aDemanda(S, fecha) {
  const out = [];
  for (const c of Object.values(S.compuestos)) {
    if (!enAgenda(c)) continue;
    const proto = protocoloVigente(S, c.compoundId, fecha);
    if (!proto || proto.modo !== 'demanda') continue;
    const semana = semanaEnCurso(S, c.compoundId, fecha, proto);
    if (semana == null) continue;
    const tramo = tramoPara(proto, semana);
    const usos = usosSemana(S, c.compoundId, fecha);
    out.push({
      compoundId: c.compoundId, nombre: c.nombre, color: c.color, via: c.via, cantidad: tramo.cantidad, tramo: tramo.nombre,
      usos, max: proto.maxPorSemana, agotado: proto.maxPorSemana != null && usos >= proto.maxPorSemana,
      hoy: dosisRegistradas(S, fecha).some((d) => d.compoundId === c.compoundId),
      conflictos: conflictos(S, c.compoundId, fecha, { soloRegistradas: false }),
    });
  }
  return out.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function usosSemana(S, compoundId, fecha) {
  const desde = lunesDe(fecha), hasta = sumarDias(desde, 7);
  return Object.values(S.dosis).filter((d) => {
    if (d.anulada || d.compoundId !== compoundId) return false;
    const f = fechaDeTs(d.ts);
    return f >= desde && f < hasta;
  }).length;
}

// Regla "no combinar el mismo día" (simétrica: alcanza con que una ficha la declare).
export function incompatibles(S, compoundId) {
  const set = new Set(S.compuestos[compoundId]?.ficha?.noCombinarCon || []);
  for (const c of Object.values(S.compuestos)) if ((c.ficha?.noCombinarCon || []).includes(compoundId)) set.add(c.compoundId);
  set.delete(compoundId);
  return [...set].filter((id) => S.compuestos[id]);
}

export function conflictos(S, compoundId, fecha, { soloRegistradas = true } = {}) {
  const ids = incompatibles(S, compoundId);
  if (!ids.length) return [];
  const reg = dosisRegistradas(S, fecha);
  const out = [];
  for (const id of ids) {
    const c = S.compuestos[id];
    if (reg.some((d) => d.compoundId === id)) { out.push({ compoundId: id, nombre: c.nombre, tipo: 'registrada' }); continue; }
    if (!soloRegistradas) {
      const proto = protocoloVigente(S, id, fecha);
      if (enAgenda(c) && proto?.modo === 'fijo' && proto.diasSemana.includes(diaSemana(fecha)) && semanaEnCurso(S, id, fecha, proto) != null) {
        out.push({ compoundId: id, nombre: c.nombre, tipo: 'programada' });
      }
    }
  }
  return out;
}

// Cantidad → mg usando la concentración del vial de referencia (si hace falta).
export function mgDeCantidad(cantidad, vialRef) {
  const u = UNIDADES[cantidad?.unit];
  const a = aNumero(cantidad?.amount);
  if (!u || !(a > 0)) return null;
  if (u.tipo === 'masa') return a * u.factorMg;
  const conc = vialRef?.concentracionMgMl;
  if (!(conc > 0)) return null;
  if (u.tipo === 'volumen') return a * u.factorMl * conc;
  if (u.tipo === 'puff') return vialRef.mlPorPuff ? a * vialRef.mlPorPuff * conc : null;
  return null;
}

// Proyección de stock: mg disponibles (sellados + lo que queda en uso) / consumo semanal del tramo vigente.
export function proyeccionStock(S, compoundId, hoy) {
  const viales = Object.values(S.viales).filter((v) => v.compoundId === compoundId);
  const enUso = viales.filter((v) => v.estado === 'en_uso' && (!v.fechaDescarte || v.fechaDescarte > hoy));
  const sellados = viales.filter((v) => v.estado === 'sellado');
  const mgEnUso = enUso.reduce((a, v) => a + (v.stock?.ok ? v.stock.value.mg : 0), 0);
  const mgSellados = sellados.reduce((a, v) => a + v.mgPorVial, 0);
  const mgDisponible = mgEnUso + mgSellados;
  const res = { mgDisponible, mgEnUso, mgSellados, nSellados: sellados.length, nEnUso: enUso.length, semanas: null, fechaAgotamiento: null, mgSemana: null, motivo: null };
  const proto = protocoloVigente(S, compoundId, hoy) || protocolosDe(S, compoundId)[0];
  if (!proto) { res.motivo = 'sin protocolo'; return res; }
  const semana = semanaEnCurso(S, compoundId, hoy, proto) ?? 1;
  const tramo = tramoPara(proto, semana);
  const vialRef = enUso.sort((a, b) => (b.fechaReconst || '').localeCompare(a.fechaReconst || ''))[0]
    || Object.values(S.viales).filter((v) => v.compoundId === compoundId && v.concentracionMgMl).sort((a, b) => (b.fechaReconst || '').localeCompare(a.fechaReconst || ''))[0];
  const mgDosis = mgDeCantidad(tramo.cantidad, vialRef);
  if (mgDosis == null) { res.motivo = 'la dosis está en volumen y no hay vial reconstituido de referencia'; return res; }
  const porSemana = proto.modo === 'fijo' ? proto.diasSemana.length : proto.maxPorSemana;
  if (!porSemana) { res.motivo = 'a demanda sin máximo semanal'; return res; }
  res.mgSemana = mgDosis * porSemana;
  res.semanas = mgDisponible / res.mgSemana;
  res.fechaAgotamiento = sumarDias(hoy, Math.floor(res.semanas * 7));
  res.nota = ciclosDe(S, compoundId).length ? 'semanas de uso ON (las pausas alargan la fecha real)' : null;
  return res;
}

// Último respaldo (SETTINGS ultimoRespaldo) → días desde entonces.
export function estadoRespaldo(S, hoy) {
  const ts = S.settings.ultimoRespaldo;
  if (!ts) return { dias: null, nivel: Object.keys(S.compuestos).length ? 'rojo' : 'ok' };
  const dias = diasEntre(fechaDeTs(ts), hoy);
  const amb = S.settings.respaldoAmbarDias ?? DEFAULTS.respaldoAmbarDias.value;
  const roj = S.settings.respaldoRojoDias ?? DEFAULTS.respaldoRojoDias.value;
  return { dias, ts, nivel: dias >= roj ? 'rojo' : dias >= amb ? 'ambar' : 'ok' };
}

// Alertas completas: ciclos/viales (plan.js) + stock + conflictos de hoy + máximos semanales.
export function alertasTodas(S, hoy) {
  const out = alertas(S, hoy);
  const umbral = S.settings.alertaStockSemanas ?? DEFAULTS.alertaStockSemanas.value;
  for (const c of Object.values(S.compuestos)) {
    if (c.estado !== 'activo') continue;
    // Solo si se está usando ahora: en pausa o sin empezar, el stock no corre.
    const fase = estadoCiclo(S, c.compoundId, hoy).fase;
    const pr = protocoloVigente(S, c.compoundId, hoy);
    if (!(fase === 'on' || (fase === 'sin_ciclo' && pr))) continue;
    const p = proyeccionStock(S, c.compoundId, hoy);
    if (p.semanas != null && p.semanas < umbral) {
      out.push({ nivel: p.semanas < 1 ? 'rojo' : 'ambar', tipo: 'stock_bajo', compoundId: c.compoundId, texto: `${c.nombre}: stock para ~${p.semanas < 1 ? Math.max(0, Math.floor(p.semanas * 7)) + ' días' : p.semanas.toFixed(1).replace('.', ',') + ' semanas'}. Pedí más.` });
    }
  }
  for (const d of dosisProgramadas(S, hoy)) {
    const reg = d.conflictos.filter((x) => x.tipo === 'registrada');
    if (!d.hecha && reg.length) out.push({ nivel: 'rojo', tipo: 'conflicto', compoundId: d.compoundId, texto: `${d.nombre} está programado hoy, pero ya registraste ${reg.map((x) => x.nombre).join(', ')}: tu regla dice no combinarlos el mismo día` });
  }
  out.push(...avisosDeFase(S, hoy));
  const orden = { fase: 0, rojo: 1, ambar: 2, info: 3 };
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

// Cambios de fase de los últimos 3 días + hoy que el usuario todavía no marcó como vistos.
// Quedan arriba de todo en Hoy hasta tocar "Visto" (o corregir el inicio).
export function avisosDeFase(S, hoy) {
  const vistos = new Set(S.settings.avisosVistos || []);
  const fmt = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
  return cambiosDeFase(S, sumarDias(hoy, -3), hoy).filter((c) => !vistos.has(c.key)).map((c) => {
    const dias = diasEntre(c.fecha, hoy);
    const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días (${fmt(c.fecha)})`;
    const esOn = c.tipo === 'inicio_on';
    return {
      nivel: 'fase', tipo: 'cambio_fase', compoundId: c.compoundId, key: c.key,
      texto: esOn ? `${c.nombre}: ${dias === 0 ? 'hoy es el día 1' : `el día 1 del ciclo fue ${cuando}`}. ${dias > 0 ? '¿Arrancaste?' : ''}`.trim()
        : `${c.nombre}: ${dias === 0 ? 'hoy empieza' : `empezó ${cuando}`} la pausa.`,
      acciones: [
        ...(esOn && dias > 0 ? [{ a: 'dia1-hoy', label: 'Día 1 = hoy' }] : []),
        { a: 'aviso-visto', label: esOn && dias > 0 ? 'Sí, arranqué' : 'Visto' },
      ],
    };
  });
}
