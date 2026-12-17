// reducer.js — replay puro del log → estado. Sin DOM, sin IndexedDB.
// Reglas (spec §6.3):
//  - Orden de replay: seq (orden de inserción local).
//  - DOSE anuladas por DOSE_VOID quedan fuera de todos los cálculos.
//  - VIAL_CORRECT cambia el vial hacia adelante; las DOSE previas conservan sus cifras congeladas.
//  - Stock = volumenTotalMl − Σ mlEfectivo de las DOSE válidas.
// Nunca lanza: los eventos inválidos o inconsistentes van a `errores`.

import { upcast, validar } from './events.js';
import { stockRestante } from './calc.js';
import { DEFAULTS } from './engine.js';

export function ordenar(events) {
  return [...events].sort((a, b) => {
    if (a.seq != null && b.seq != null) return a.seq - b.seq;
    return ((Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0)) || (a.id || '').localeCompare(b.id || '');
  });
}

export function estadoVacio() {
  return {
    compuestos: {}, viales: {}, dosis: {}, protocolos: {}, ciclos: {},
    reacciones: [], labs: [], notas: [], settings: {},
    anulados: new Set(), eventos: [], porId: {}, errores: [],
    sitiosUso: {},
  };
}

export function replay(rawEvents) {
  const S = estadoVacio();
  const voids = [];
  for (const raw of ordenar(rawEvents || [])) {
    let ev;
    try { ev = upcast(raw); } catch (e) { S.errores.push({ id: raw?.id, seq: raw?.seq, msg: e.message }); continue; }
    if (ev?.id && S.porId[ev.id]) { S.errores.push({ id: ev.id, seq: ev.seq, msg: 'id duplicado: ignorado' }); continue; }
    const errs = validar(ev);
    if (errs.length) { S.errores.push({ id: ev?.id, seq: ev?.seq, msg: `${ev?.type}: ${errs.join(', ')}` }); continue; }
    S.eventos.push(ev);
    S.porId[ev.id] = ev;
    const msg = aplicar(S, ev, voids);
    if (msg) S.errores.push({ id: ev.id, seq: ev.seq, msg: `${ev.type}: ${msg}` });
  }

  // Anulaciones: se aplican al final para que el orden relativo no importe.
  for (const ev of voids) {
    const t = S.porId[ev.payload.targetEventId];
    if (!t) { S.errores.push({ id: ev.id, seq: ev.seq, msg: 'DOSE_VOID: evento objetivo inexistente' }); continue; }
    if (t.type !== 'DOSE') { S.errores.push({ id: ev.id, seq: ev.seq, msg: `DOSE_VOID: el objetivo es ${t.type}, no DOSE` }); continue; }
    S.anulados.add(t.id);
    const d = S.dosis[t.payload.doseId];
    if (d) { d.anulada = true; d.motivoAnulacion = ev.payload.motivo; d.anuladaPor = ev.id; }
  }

  // Derivados por vial.
  for (const v of Object.values(S.viales)) {
    const validas = v.doseIds.map((id) => S.dosis[id]).filter((d) => d && !d.anulada);
    v.dosisValidas = validas.length;
    v.stock = v.estado === 'sellado' ? null : stockRestante(v, validas);
  }
  // Último uso de cada sitio (solo dosis válidas).
  for (const d of Object.values(S.dosis)) {
    if (d.anulada || !d.sitio) continue;
    const m = (S.sitiosUso[d.via] ||= {});
    if (!m[d.sitio] || m[d.sitio] < d.ts) m[d.sitio] = d.ts;
  }
  return S;
}

function aplicar(S, ev, voids) {
  const p = ev.payload;
  switch (ev.type) {
    case 'COMPOUND_DEFINE':
      if (S.compuestos[p.compoundId]) return 'compuesto ya definido';
      S.compuestos[p.compoundId] = { estado: 'activo', tags: [], ...p, definidoEn: ev.ts };
      return;
    case 'COMPOUND_UPDATE': {
      const c = S.compuestos[p.compoundId];
      if (!c) return 'compuesto inexistente';
      const { compoundId, ficha, ...campos } = p;
      if (campos.estado && campos.estado !== c.estado) c.estadoDesde = ev.ts.slice(0, 10);
      Object.assign(c, campos);
      if (ficha) c.ficha = { ...(c.ficha || {}), ...ficha };
      return;
    }
    case 'VIAL_ADD':
      if (S.viales[p.vialId]) return 'vial ya existe';
      if (!S.compuestos[p.compoundId]) return 'compuesto inexistente';
      S.viales[p.vialId] = {
        vialId: p.vialId, compoundId: p.compoundId, mgPorVial: p.mgPorVial, lote: p.lote || '',
        vencimiento: p.vencimiento || null, ubicacion: p.ubicacion, estado: 'sellado', ingreso: ev.ts,
        solventes: null, volumenTotalMl: null, concentracionMgMl: null, fechaReconst: null,
        validezDias: null, fechaDescarte: null, mlPorPuff: null,
        descarte: null, correcciones: [], doseIds: [], eventIds: [ev.id],
      };
      return;
    case 'VIAL_RECONSTITUTE': {
      const v = S.viales[p.vialId];
      if (!v) return 'vial inexistente';
      if (v.estado !== 'sellado') return 'vial ya reconstituido o descartado';
      Object.assign(v, {
        estado: 'en_uso', solventes: p.solventes, volumenTotalMl: p.volumenTotalMl,
        concentracionMgMl: p.concentracionMgMl, fechaReconst: p.fecha, validezDias: p.validezDias ?? null,
        fechaDescarte: p.fechaDescarte, mlPorPuff: p.mlPorPuff ?? null, reconstEventId: ev.id,
      });
      v.eventIds.push(ev.id);
      return;
    }
    case 'VIAL_CORRECT': {
      const v = S.viales[p.vialId];
      if (!v) return 'vial inexistente';
      if (p.targetEventId && !S.porId[p.targetEventId]) return 'evento objetivo inexistente';
      const permitidos = ['mgPorVial', 'lote', 'vencimiento', 'ubicacion', 'volumenTotalMl', 'concentracionMgMl', 'fechaDescarte', 'mlPorPuff', 'validezDias', 'fecha'];
      for (const [k, val] of Object.entries(p.campos)) {
        if (!permitidos.includes(k)) continue;
        if (k === 'fecha') v.fechaReconst = val; else v[k] = val;
      }
      v.correcciones.push({ eventId: ev.id, ts: ev.ts, campos: p.campos, motivo: p.motivo });
      v.eventIds.push(ev.id);
      return;
    }
    case 'VIAL_DISCARD': {
      const v = S.viales[p.vialId];
      if (!v) return 'vial inexistente';
      if (v.estado === 'descartado') return 'vial ya descartado';
      v.estado = 'descartado';
      v.descarte = { motivo: p.motivo, notas: p.notas || '', ts: ev.ts };
      v.eventIds.push(ev.id);
      return;
    }
    case 'DOSE': {
      const v = S.viales[p.vialId];
      if (!v) return 'vial inexistente';
      if (S.dosis[p.doseId]) return 'doseId duplicado';
      S.dosis[p.doseId] = { ...p, eventId: ev.id, ts: ev.ts, anulada: false };
      v.doseIds.push(p.doseId);
      if (v.estado !== 'en_uso') return `dosis registrada sobre un vial ${v.estado}`; // se guarda igual, con aviso
      return;
    }
    case 'DOSE_VOID':
      voids.push(ev);
      return;
    case 'PROTOCOL':
      if (!S.compuestos[p.compoundId]) return 'compuesto inexistente';
      S.protocolos[p.protocolId] = { ...p, cerrado: null, eventId: ev.id, seq: ev.seq ?? 0 };
      return;
    case 'PROTOCOL_END': {
      const pr = S.protocolos[p.protocolId];
      if (!pr) return 'protocolo inexistente';
      pr.cerrado = { fecha: p.fecha, motivo: p.motivo || '' };
      return;
    }
    case 'CYCLE_START':
      if (S.ciclos[p.cycleId]) return 'ciclo ya existe';
      S.ciclos[p.cycleId] = { ...p, fin: null, motivoFin: null, eventId: ev.id };
      return;
    case 'CYCLE_END': {
      const c = S.ciclos[p.cycleId];
      if (!c) return 'ciclo inexistente';
      // Un CYCLE_END posterior reemplaza al anterior (corregir el último día de aplicación).
      c.fin = p.fecha;
      c.motivoFin = p.motivo || '';
      c.reiniciar = p.reiniciar !== false;
      return;
    }
    case 'CYCLE_CORRECT': {
      const c = S.ciclos[p.cycleId];
      if (!c) return 'ciclo inexistente';
      c.fecha = p.fecha;
      if (c.fin && c.fin <= p.fecha) c.fin = null;
      return;
    }
    case 'REACTION': S.reacciones.push({ ...p, eventId: ev.id, ts: ev.ts }); return;
    case 'LAB': S.labs.push({ ...p, eventId: ev.id }); return;
    case 'NOTE': S.notas.push({ ...p, eventId: ev.id, ts: ev.ts }); return;
    case 'SETTINGS': S.settings[p.clave] = p.valor; return;
    default: return 'tipo sin reducer';
  }
}

// Lee un ajuste con fallback al default del engine (que trae su `src`).
export function ajuste(S, clave) {
  if (clave in S.settings) return { value: S.settings[clave], src: 'usuario' };
  return DEFAULTS[clave] ?? { value: undefined, src: 'desconocido' };
}
