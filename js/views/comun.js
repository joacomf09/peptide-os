// views/comun.js — piezas de UI compartidas entre vistas.
import { UNIDADES, ESTADOS_COMPUESTO } from '../engine.js';
import { calcularDosis, fmtMg, fmtUi, fmtMl, fmtMcg } from '../calc.js';
import { esc, badge, fechaCorta } from '../ui.js';
import { edadVial, vialesEnUso } from '../plan.js';

export function vialDeReferencia(S, compoundId, hoy) {
  return Object.values(S.viales)
    .filter((v) => v.compoundId === compoundId && v.estado === 'en_uso' && (!v.fechaDescarte || v.fechaDescarte > hoy) && !(v.stock?.ok && v.stock.value.mL <= 0))
    .sort((a, b) => (a.fechaReconst || '').localeCompare(b.fechaReconst || ''))[0] || null;
}

// "20 UI" + equivalencias con el vial en uso: "= 0,20 mL = 1 mg"
export function cantidadTxt(cantidad, vial) {
  const u = UNIDADES[cantidad.unit];
  const base = `${fmtMg(cantidad.amount)} ${u?.label ?? cantidad.unit}`;
  if (!vial) return { base, eq: '' };
  const r = calcularDosis({ cantidad, vial });
  if (!r.ok) return { base, eq: '' };
  const v = r.value;
  const partes = [];
  if (cantidad.unit !== 'UI_U100' && cantidad.unit !== 'puff') partes.push(`${fmtUi(v.ui)} UI`);
  if (cantidad.unit !== 'mL') partes.push(`${fmtMl(v.mL)} mL`);
  if (cantidad.unit !== 'mg' && cantidad.unit !== 'mcg') partes.push(v.mcg >= 1000 ? `${String(Math.round(v.mcg / 10) / 100).replace('.', ',')} mg` : `${fmtMcg(v.mcg)} mcg`);
  return { base, eq: partes.join(' · ') };
}

// Chip "reconstituido hace N días" con el color de la edad del vial.
export function chipEdadVial(v, hoy) {
  const e = edadVial(v.fechaReconst, hoy);
  if (!e) return '';
  const txt = e.dias === 0 ? 'reconstituido hoy' : e.dias === 1 ? 'reconstituido hace 1 día' : `reconstituido hace ${e.dias} días`;
  return badge(`${txt}${e.fase === 'descartar' ? ' · descartar' : ''}`, e.tono);
}

// Una línea por vial abierto: chip de edad + fecha. Sin vial: aviso.
export function vialesLineaHtml(S, compoundId, hoy) {
  const vs = vialesEnUso(S, compoundId);
  if (!vs.length) return '<span class="muted small">Sin vial en uso</span>';
  return vs.map((v) => `<span class="vial-edad">${chipEdadVial(v, hoy)}<small class="muted mono">${vs.length > 1 ? `#${esc(v.vialId.slice(0, 4))} · ` : ''}${fechaCorta(v.fechaReconst)}</small></span>`).join('');
}

export const estadoBadge = (estado) => {
  const e = ESTADOS_COMPUESTO[estado] || ESTADOS_COMPUESTO.activo;
  return badge(e.label, e.tono);
};

export function alertasCompuestoHtml(c) {
  const t = c?.ficha?.alertas?.trim();
  if (!t) return '';
  return `<div class="alerta-ficha">⚠ ${esc(t)}</div>`;
}
