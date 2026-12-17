// avisos.js — fuente ÚNICA de avisos para todas las pantallas (ficha p. 5 y p. 10).
// Reutiliza las reglas existentes (alertasTodas / avisosDeFase de agenda.js): no crea reglas nuevas,
// solo las agrupa por compuesto y causa y les pone un texto corto.
import { alertasTodas, avisosDeFase } from './agenda.js';

const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dm = (f) => { const [, m, d] = f.split('-').map(Number); return `${d} ${MESES_C[m - 1]}`; };
const fechaEn = (txt) => txt.match(/\d{4}-\d{2}-\d{2}/)?.[0] || null;

// Texto corto por tipo de alerta. `vial`: la acción lleva al vial.
const CAUSAS = {
  sin_vial:        { corto: 'Sin vial válido', vial: true },
  vial_vencido:    { corto: 'Vial con descarte superado', vial: true, det: (a) => fechaEn(a.texto) && `Descarte el ${dm(fechaEn(a.texto))}` },
  sobregiro:       { corto: 'Volumen registrado mayor al del vial', vial: true },
  stock_bajo:      { corto: 'Existencias bajas', vial: true, det: (a) => /~0 días/.test(a.texto) ? 'Sin existencias' : 'Existencias para pocos días' },
  conflicto:       { corto: 'Combinación marcada como no compatible hoy' },
  vial_por_vencer: { corto: 'Vial por vencer', vial: true, det: (a) => fechaEn(a.texto) && `Descarte el ${dm(fechaEn(a.texto))}` },
  poco_stock:      { corto: 'Queda poco en el vial', vial: true },
  sellado_vencido: { corto: 'Vial sellado vencido', vial: true },
};
// Notas de fase (van en la agenda y en "Cambios de fase", no como incidencia).
export const NOTAS_FASE = {
  pausa_manana: 'Descanso desde mañana',
  fin_pausa_manana: 'Termina el descanso mañana',
  ventana_pausa: 'Mínimo de días cumplido',
  pausa_terminada: 'Descanso completo',
  preparar_vial: 'Preparar el vial esta noche',
};

export function avisos(S, hoy) {
  const todas = alertasTodas(S, hoy).filter((a) => a.tipo !== 'cambio_fase');
  const porComp = new Map();
  const notas = {};
  for (const a of todas) {
    if (NOTAS_FASE[a.tipo]) { (notas[a.compoundId] ||= []).push(NOTAS_FASE[a.tipo]); continue; }
    const c = CAUSAS[a.tipo] || { corto: a.texto };
    const key = a.compoundId || a.vialId || a.tipo;
    if (!porComp.has(key)) porComp.set(key, { compoundId: a.compoundId, nombre: S.compuestos[a.compoundId]?.nombre || 'Vial', nivel: a.nivel, causas: [], detalles: [], vial: false, vialIds: [], textos: [] });
    const g = porComp.get(key);
    if (a.nivel === 'rojo') g.nivel = 'rojo';
    if (!g.causas.includes(c.corto)) g.causas.push(c.corto);
    const det = c.det?.(a);
    if (det && !g.detalles.includes(det)) g.detalles.push(det);
    g.vial ||= !!c.vial;
    if (a.vialId) g.vialIds.push(a.vialId);
    g.textos.push(a.texto);
  }
  const grupos = [...porComp.values()].map((g) => ({
    ...g,
    titulo: `${g.nombre} · ${g.causas[0]}`,
    detalle: [...g.detalles, ...g.causas.slice(1)].join(' · '),
    accion: g.vial
      ? { label: 'Revisar vial', href: `#viales/${encodeURIComponent(g.compoundId)}${g.vialIds[0] ? `/${encodeURIComponent(g.vialIds[0])}` : ''}` }
      : { label: 'Ver compuesto', href: `#compuestos/${encodeURIComponent(g.compoundId)}` },
  }));
  const orden = { rojo: 0, ambar: 1, info: 2 };
  grupos.sort((a, b) => orden[a.nivel] - orden[b.nivel] || a.nombre.localeCompare(b.nombre));
  return { incidencias: grupos, notas, novedades: avisosDeFase(S, hoy) };
}

export function avisosDe(S, hoy, compoundId) {
  const a = avisos(S, hoy);
  return { incidencias: a.incidencias.filter((g) => g.compoundId === compoundId), notas: a.notas[compoundId] || [], novedades: a.novedades.filter((n) => n.compoundId === compoundId) };
}
