// plan.js — lógica pura de ciclos ON/pausa, alertas y resúmenes (sin DOM).
// La app NO inventa duraciones: usa el `plan` que el usuario cargó en la ficha del
// compuesto y que quedó congelado en el CYCLE_START.
//
// Convenciones de fecha (todas 'YYYY-MM-DD' locales):
//  - Día 1 del ON = fecha del CYCLE_START.
//  - La pausa arranca el día start + (onDiasMax ?? onDias), salvo CYCLE_END antes:
//    en ese caso la pausa arranca la fecha del CYCLE_END.
//  - Con onDiasMax > onDias, entre ambos hay una "ventana": se puede pasar a pausa.

import { sumarDias } from './events.js';
import { DEFAULTS, EDAD_VIAL } from './engine.js';

export function diasEntre(a, b) {
  const t = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

export function ciclosDe(S, compoundId) {
  return Object.values(S.ciclos)
    .filter((c) => c.compoundIds.includes(compoundId) && c.tipo === 'on')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.eventId || '').localeCompare(b.eventId || ''));
}

// Fechas clave de un ciclo según su plan congelado.
export function fechasCiclo(c) {
  const plan = c.plan;
  if (!plan) return { inicio: c.fecha, inicioPausa: c.fin || null, finPausa: null, ventanaDesde: null };
  const maxOn = plan.onDiasMax ?? plan.onDias;
  const pausaAuto = sumarDias(c.fecha, maxOn);
  const inicioPausa = c.fin && c.fin < pausaAuto ? c.fin : pausaAuto;
  return {
    inicio: c.fecha,
    ventanaDesde: plan.onDiasMax != null && plan.onDiasMax > plan.onDias ? sumarDias(c.fecha, plan.onDias) : null,
    inicioPausa,
    finPausa: sumarDias(inicioPausa, plan.pausaDias), // primer día sin pausa
  };
}

// Primer día en que el compuesto "corrió" en la app: el effectiveFrom más antiguo de sus protocolos.
export function inicioEstimado(S, compoundId) {
  const fs = Object.values(S.protocolos).filter((p) => p.compoundId === compoundId).map((p) => p.effectiveFrom).sort();
  return fs[0] || null;
}

// Ciclo vigente en `hoy`, con dos reglas automáticas (v0.2.1):
//  1. Sin ciclos registrados pero con plan, estado activo y protocolo → ciclo virtual desde
//     inicioEstimado (marcado `virtual` + `estimado`).
//  2. Rollover: si la pausa terminó, el compuesto sigue activo y su plan se repite, arranca solo un nuevo ON el día
//     siguiente a la pausa, y así sucesivamente (ciclos virtuales con `auto`).
//  Pausar / retomar / corregir inicio materializan eventos reales (ver acciones de Hoy).
export function cicloVigente(S, compoundId, hoy) {
  const comp = S.compuestos[compoundId];
  const lista = ciclosDe(S, compoundId);
  let c = [...lista].reverse().find((x) => x.fecha <= hoy) || null;
  if (!c) {
    const futuro = lista.find((x) => x.fecha > hoy);
    if (futuro) return futuro;
    const desde = inicioEstimado(S, compoundId);
    if ((comp?.estado === 'activo' || comp?.estado === 'pendiente') && comp?.ficha?.plan && desde) {
      c = { cycleId: `virtual-${compoundId}-${desde}`, compoundIds: [compoundId], tipo: 'on', fecha: desde, plan: comp.ficha.plan, fin: null, virtual: true, estimado: true };
      if (desde > hoy) return c; // arranque futuro según el protocolo
    } else return null;
  }
  // Coherencia estado ↔ ciclo: un compuesto detenido/freezer/archivado no puede seguir en ON.
  // Si quedó un ciclo abierto (datos viejos), se considera cerrado el día del cambio de estado.
  if (['detenido', 'freezer', 'archivado'].includes(comp?.estado) && !c.fin && c.plan) {
    const corte = comp.estadoDesde && comp.estadoDesde > c.fecha ? comp.estadoDesde : sumarDias(c.fecha, 1);
    if (corte <= sumarDias(c.fecha, c.plan.onDiasMax ?? c.plan.onDias)) c = { ...c, fin: corte, reiniciar: false };
  }
  // Si el ciclo vigente ya terminó y hay uno real programado más adelante (p. ej. el usuario corrió
  // el inicio a mañana), se muestra ese como próximo en vez de inventar un ciclo automático.
  const proxReal = (desdeFecha) => lista.find((x) => x.fecha > desdeFecha && x.fecha > hoy);
  if (c.plan) {
    const f0 = fechasCiclo(c);
    if (f0.finPausa && hoy >= f0.finPausa && proxReal(c.fecha)) return proxReal(c.fecha);
  }
  // Rollover solo para compuestos activos cuyo plan se repite (plan.repetir !== false) y cuyo
  // ciclo no se cerró con "paro el ciclo" (reiniciar:false).
  if (comp?.estado !== 'activo' || !c.plan || c.plan.repetir === false || c.reiniciar === false) return c;
  const total = (c.plan.onDiasMax ?? c.plan.onDias) + c.plan.pausaDias;
  if (!(total > 0)) return c;
  let guard = 0;
  while (guard++ < 500) {
    const f = fechasCiclo(c);
    if (!f.finPausa || hoy < f.finPausa) break;
    const sig = lista.find((x) => x.fecha > c.fecha && x.fecha <= hoy);
    if (sig) { c = sig; continue; }
    if (proxReal(c.fecha)) return proxReal(c.fecha);
    if (c.reiniciar === false) break;
    c = { cycleId: `auto-${compoundId}-${f.finPausa}`, compoundIds: [compoundId], tipo: 'on', fecha: f.finPausa, plan: c.plan, fin: null, virtual: true, auto: true };
  }
  return c;
}

export function estadoCiclo(S, compoundId, hoy) {
  const c = cicloVigente(S, compoundId, hoy);
  if (!c) return { fase: 'sin_ciclo' };
  const f = fechasCiclo(c);
  const base = { ciclo: c, ...f, plan: c.plan, virtual: !!c.virtual, estimado: !!c.estimado, auto: !!c.auto };
  if (hoy < c.fecha) return { ...base, fase: 'futuro', empiezaEn: diasEntre(hoy, c.fecha) };
  if (!c.plan) {
    if (c.fin && hoy >= c.fin) return { ...base, fase: 'cerrado' };
    return { ...base, fase: 'on', dia: diasEntre(c.fecha, hoy) + 1, sinPlan: true };
  }
  if (hoy < f.inicioPausa) {
    const dia = diasEntre(c.fecha, hoy) + 1;
    return {
      ...base, fase: 'on', dia,
      minDias: c.plan.onDias, maxDias: diasEntre(c.fecha, f.inicioPausa), // con último día cargado, se acorta
      restantes: diasEntre(hoy, f.inicioPausa),
      enVentana: f.ventanaDesde != null && hoy >= f.ventanaDesde,
    };
  }
  if (hoy < f.finPausa) {
    return { ...base, fase: 'pausa', diaPausa: diasEntre(f.inicioPausa, hoy) + 1, pausaDias: c.plan.pausaDias, restantes: diasEntre(hoy, f.finPausa) };
  }
  return { ...base, fase: 'pausa_terminada', desde: f.finPausa, diasDesde: diasEntre(f.finPausa, hoy) };
}

// Edad de un vial reconstituido y su tono. Independiente de `validezDias`: es una referencia visual.
export function edadVial(fechaReconst, hoy) {
  if (!fechaReconst) return null;
  const dias = diasEntre(fechaReconst, hoy);
  if (dias < 0) return { dias, tono: 'green', fase: 'futuro' };
  const { naranjaDesde, rojoDesde, lilaDesde } = EDAD_VIAL;
  const tono = dias >= lilaDesde ? 'violet' : dias >= rojoDesde ? 'red' : dias >= naranjaDesde ? 'orange' : 'green';
  return { dias, tono, fase: tono === 'violet' ? 'descartar' : tono === 'red' ? 'pasado' : tono === 'orange' ? 'atencion' : 'reciente' };
}

// Viales abiertos del compuesto, el más reciente primero. No filtra por fecha de descarte:
// justamente cuando un vial se pasa de edad es cuando más hay que verlo.
export function vialesEnUso(S, compoundId) {
  return Object.values(S.viales)
    .filter((v) => v.compoundId === compoundId && v.estado === 'en_uso')
    .sort((a, b) => (b.fechaReconst || '').localeCompare(a.fechaReconst || ''));
}

export function vialesUsables(S, compoundId, fecha) {
  return Object.values(S.viales).filter((v) =>
    v.compoundId === compoundId && v.estado === 'en_uso' && !(v.stock?.ok && v.stock.value.mL <= 0) && (!v.fechaDescarte || v.fechaDescarte > fecha));
}

const nombreDe = (S, id) => S.compuestos[id]?.nombre ?? '?';

// Alertas para la vista Hoy / la ficha. nivel: info | ambar | rojo
export function alertas(S, hoy, { umbralVencDias = DEFAULTS.alertaVencimientoDias.value } = {}) {
  const out = [];
  const manana = sumarDias(hoy, 1);
  for (const comp of Object.values(S.compuestos)) {
    const id = comp.compoundId, n = comp.nombre;
    const e = estadoCiclo(S, id, hoy);
    const sinVialManana = vialesUsables(S, id, manana).length === 0;
    if (e.fase === 'on') {
      const usaViales = Object.values(S.viales).some((v) => v.compoundId === id);
      if (usaViales && vialesUsables(S, id, hoy).length === 0) out.push({ nivel: 'rojo', tipo: 'sin_vial', compoundId: id, texto: `${n}: ciclo en curso sin vial en uso válido` });
      if (!e.sinPlan && e.restantes === 1) out.push({ nivel: 'ambar', tipo: 'pausa_manana', compoundId: id, texto: `${n}: mañana empieza la pausa de ${e.plan.pausaDias} días (hoy es el día ${e.dia} de ${e.maxDias})` });
      else if (e.enVentana) out.push({ nivel: 'info', tipo: 'ventana_pausa', compoundId: id, texto: `${n}: día ${e.dia}, ya cumpliste el mínimo de ${e.minDias}. Podés pasar a pausa cuando quieras (máx. ${e.maxDias})` });
    }
    if (e.fase === 'pausa' && e.restantes === 1) {
      out.push({ nivel: 'ambar', tipo: 'fin_pausa_manana', compoundId: id, texto: `${n}: mañana termina la pausa.${sinVialManana ? ' Esta noche prepará el vial.' : ''}` });
    }
    if (e.fase === 'futuro' && e.empiezaEn === 1 && sinVialManana) {
      out.push({ nivel: 'ambar', tipo: 'preparar_vial', compoundId: id, texto: `${n}: arranca mañana. Esta noche prepará el vial.` });
    }
    if (e.fase === 'pausa_terminada' && e.diasDesde <= 30) {
      out.push({ nivel: 'info', tipo: 'pausa_terminada', compoundId: id, accion: 'empezar', texto: `${n}: descanso completo (${e.plan.pausaDias} d). Ya podés empezar un ciclo nuevo.` });
    }
  }
  for (const v of Object.values(S.viales)) {
    const n = nombreDe(S, v.compoundId);
    if (v.estado === 'en_uso') {
      if (v.fechaDescarte && v.fechaDescarte <= hoy) out.push({ nivel: 'rojo', tipo: 'vial_vencido', vialId: v.vialId, compoundId: v.compoundId, texto: `Vial de ${n} pasó su fecha de descarte (${v.fechaDescarte})` });
      else if (v.fechaDescarte && diasEntre(hoy, v.fechaDescarte) <= umbralVencDias) out.push({ nivel: 'ambar', tipo: 'vial_por_vencer', vialId: v.vialId, compoundId: v.compoundId, texto: `Vial de ${n} se descarta el ${v.fechaDescarte}` });
      if (v.stock?.ok && v.stock.value.sobregiro) out.push({ nivel: 'rojo', tipo: 'sobregiro', vialId: v.vialId, compoundId: v.compoundId, texto: `Vial de ${n}: registraste más volumen del que tenía. Revisá las dosis o corregí el vial` });
      else if (v.stock?.ok && v.stock.value.fraccion < 0.15) out.push({ nivel: 'ambar', tipo: 'poco_stock', vialId: v.vialId, compoundId: v.compoundId, texto: `Vial de ${n}: queda ${Math.round(v.stock.value.fraccion * 100)} %` });
    }
    if (v.estado === 'sellado' && v.vencimiento && v.vencimiento <= hoy) out.push({ nivel: 'ambar', tipo: 'sellado_vencido', vialId: v.vialId, compoundId: v.compoundId, texto: `Vial sellado de ${n} vencido (${v.vencimiento})` });
  }
  const orden = { rojo: 0, ambar: 1, info: 2 };
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

export function resumenAnual(S, compoundId, year) {
  const y = String(year);
  const ciclos = ciclosDe(S, compoundId).filter((c) => c.fecha.startsWith(y)).length;
  const dosis = Object.values(S.dosis).filter((d) => d.compoundId === compoundId && !d.anulada && d.ts.startsWith(y));
  return { ciclos, dosis: dosis.length, mcgTotal: dosis.reduce((a, d) => a + d.mcgEfectivo, 0) };
}

export function ultimaReconstitucion(S, compoundId) {
  return Object.values(S.viales)
    .filter((v) => v.compoundId === compoundId && v.fechaReconst)
    .sort((a, b) => b.fechaReconst.localeCompare(a.fechaReconst))[0] || null;
}

// ── Calendario iOS (.ics) ───────────────────────────────────
// Una PWA en iPhone no puede programar notificaciones locales. El Calendario sí:
// se generan eventos con alarma para los hitos del ciclo.
const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const icsLocal = (fecha, hhmm) => `${fecha.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;

export function hitosCiclo(compuesto, ciclo) {
  const f = fechasCiclo(ciclo);
  const n = compuesto.nombre;
  const plan = ciclo.plan;
  if (!plan) return [];
  const h = [];
  if (f.ventanaDesde) h.push({ fecha: f.ventanaDesde, hora: '09:00', titulo: `${n}: mínimo ON cumplido (${plan.onDias} días)`, texto: `Podés pasar a pausa. Máximo ${plan.onDiasMax} días.` });
  if (plan.pausaDias > 0) {
    h.push({ fecha: sumarDias(f.inicioPausa, -1), hora: '20:00', titulo: `${n}: mañana empieza la pausa`, texto: `Pausa de ${plan.pausaDias} días, hasta el ${sumarDias(f.finPausa, -1)}.` });
    h.push({ fecha: sumarDias(f.finPausa, -1), hora: '20:00', titulo: `${n}: mañana termina la pausa`, texto: 'Si vas a retomar, prepará el vial esta noche.' });
  }
  h.push({ fecha: f.finPausa, hora: '09:00', titulo: `${n}: terminó la pausa`, texto: '¿Empezamos de nuevo? Abrí PEPTIDE OS y tocá "Empiezo hoy".' });
  return h;
}

export function icsCiclo(compuesto, ciclo, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PEPTIDE OS//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  hitosCiclo(compuesto, ciclo).forEach((h, i) => {
    lines.push('BEGIN:VEVENT',
      `UID:${ciclo.cycleId}-${i}@peptide-os`, `DTSTAMP:${stamp}`,
      `DTSTART:${icsLocal(h.fecha, h.hora)}`, `DURATION:PT15M`,
      `SUMMARY:${icsEsc(h.titulo)}`, `DESCRIPTION:${icsEsc(h.texto)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(h.titulo)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// Cambios de fase en un rango de fechas (incluye ciclos automáticos y estimados).
// tipo: 'inicio_on' | 'inicio_pausa'. `key` estable para marcar como visto y para el .ics.
export function cambiosDeFase(S, desde, hasta) {
  const out = [];
  for (const c of Object.values(S.compuestos)) {
    if (c.estado === 'archivado' || c.estado === 'freezer') continue;
    let prev = estadoCiclo(S, c.compoundId, sumarDias(desde, -1)).fase;
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
      const e = estadoCiclo(S, c.compoundId, f);
      if (e.fase === 'on' && prev !== 'on') out.push({ compoundId: c.compoundId, nombre: c.nombre, fecha: f, tipo: 'inicio_on', key: `${c.compoundId}:on:${f}`, estado: e });
      if (e.fase === 'pausa' && prev === 'on') out.push({ compoundId: c.compoundId, nombre: c.nombre, fecha: f, tipo: 'inicio_pausa', key: `${c.compoundId}:pausa:${f}`, estado: e });
      prev = e.fase;
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre));
}

// .ics con todos los cambios de fase de los próximos N días: alarma 20:00 del día anterior y 09:00 del día.
export function icsCambiosDeFase(S, hoy, dias = 120, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PEPTIDE OS//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:PEPTIDE OS'];
  const cambios = cambiosDeFase(S, sumarDias(hoy, 1), sumarDias(hoy, dias));
  for (const c of cambios) {
    const titulo = c.tipo === 'inicio_on' ? `${c.nombre}: día 1 del ciclo ON` : `${c.nombre}: empieza la pausa (${c.estado.plan?.pausaDias ?? '?'} d)`;
    const texto = c.tipo === 'inicio_on' ? 'Si no arrancás hoy, corregí el inicio en PEPTIDE OS (Hoy → Inicio ✎).' : 'Desde hoy no hay dosis de este compuesto.';
    lines.push('BEGIN:VEVENT', `UID:${c.key.replace(/:/g, '-')}@peptide-os`, `DTSTAMP:${stamp}`,
      `DTSTART:${icsLocal(c.fecha, '09:00')}`, 'DURATION:PT15M', `SUMMARY:${icsEsc(titulo)}`, `DESCRIPTION:${icsEsc(texto)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc('Mañana: ' + titulo)}`, 'TRIGGER:-PT13H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(titulo)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return { ics: lines.join('\r\n') + '\r\n', n: cambios.length };
}

// Descanso: día actual, mínimo y recomendado (plan.pausaMinDias / plan.pausaDias) y fechas clave.
export function descanso(e) {
  if (!e?.plan || !(e.fase === 'pausa' || e.fase === 'pausa_terminada')) return null;
  const rec = e.plan.pausaDias, min = e.plan.pausaMinDias ?? rec;
  const dia = e.fase === 'pausa' ? e.diaPausa : rec + (e.diasDesde ?? 0) + 1;
  const hecho = dia - 1; // días completos de descanso
  return {
    dia, rec, min, hecho,
    desdeMin: sumarDias(e.inicioPausa, min), desdeRec: sumarDias(e.inicioPausa, rec),
    pct: rec ? Math.min(1, hecho / rec) : 1,
    nivel: hecho >= rec ? 'listo' : hecho >= min ? 'minimo' : 'descansando',
  };
}
