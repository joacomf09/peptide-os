// views/calendario.js — mes (lunes a domingo) con puntos por compuesto, día seleccionado con detalle.
import { MESES, DIAS_CORTOS } from '../engine.js';
import { sumarDias } from '../events.js';
import { dosisProgramadas, dosisRegistradas, aDemanda } from '../agenda.js';
import { ciclosDe, fechasCiclo } from '../plan.js';
import { esc, dot } from '../ui.js';
import { fechaLarga } from './hoy.js';
import { cantidadTxt, vialDeReferencia } from './comun.js';

const p2 = (n) => String(n).padStart(2, '0');

function celdasMes(y, m) {
  const primero = `${y}-${p2(m + 1)}-01`;
  const dow = new Date(`${primero}T12:00:00`).getDay();
  const inicio = sumarDias(primero, dow === 0 ? -6 : 1 - dow);
  const dias = [];
  for (let i = 0; i < 42; i++) dias.push(sumarDias(inicio, i));
  // recorta la última semana si es entera del mes siguiente
  while (dias.length > 35 && dias[dias.length - 7].slice(5, 7) !== p2(m + 1)) dias.splice(-7);
  return dias;
}

// Hitos de ciclo en la fecha (inicio de ON, inicio de pausa, fin de pausa).
function hitos(S, f) {
  const out = [];
  for (const c of Object.values(S.compuestos)) {
    for (const ci of ciclosDe(S, c.compoundId)) {
      const fc = fechasCiclo(ci);
      if (ci.fecha === f) out.push({ c, txt: 'arranca ON' });
      if (fc.inicioPausa === f) out.push({ c, txt: 'empieza la pausa' });
      if (fc.finPausa === f) out.push({ c, txt: 'termina la pausa' });
    }
  }
  return out;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  const [y, m] = (ctx._calMes || hoy.slice(0, 7)).split('-').map(Number);
  const sel = ctx._calDia || hoy;
  const dias = celdasMes(y, m - 1);
  const usados = new Map();

  const celdas = dias.map((f) => {
    const futuroOHoy = f >= hoy;
    const reg = dosisRegistradas(S, f);
    const prog = dosisProgramadas(S, f);
    // Pasado: lo registrado (lleno) + lo programado no hecho (vacío). Futuro: lo programado.
    const puntos = [];
    const regIds = new Set(reg.map((d) => d.compoundId));
    for (const id of regIds) puntos.push({ c: S.compuestos[id], lleno: true });
    for (const d of prog) if (!regIds.has(d.compoundId)) puntos.push({ c: S.compuestos[d.compoundId], lleno: false, falta: !futuroOHoy });
    puntos.forEach((p) => p.c && usados.set(p.c.compoundId, p.c));
    const h = hitos(S, f);
    const otroMes = f.slice(5, 7) !== p2(m);
    return `<button class="cal-d ${otroMes ? 'otro' : ''} ${f === hoy ? 'hoy' : ''} ${f === sel ? 'sel' : ''}" data-a="cal-dia" data-f="${f}">
      <span class="n">${Number(f.slice(8))}</span>${h.length ? '<span class="hito">◆</span>' : ''}
      <span class="pts">${puntos.slice(0, 8).map((p) => `<i class="${p.falta ? 'falta' : p.lleno ? '' : 'vacio'}" style="--c:${esc(p.c?.color || '#888')}"></i>`).join('')}</span>
    </button>`;
  }).join('');

  // Detalle del día seleccionado
  const reg = dosisRegistradas(S, sel);
  const prog = dosisProgramadas(S, sel);
  const dem = aDemanda(S, sel);
  const h = hitos(S, sel);
  const regIds = new Set(reg.map((d) => d.compoundId));
  const hora = (ts) => { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const detalle = `
    <section class="card dia">
      <div class="dia-head"><b>${fechaLarga(sel)}</b>${sel === hoy ? ' <span class="badge green">HOY</span>' : ''}</div>
      ${h.map((x) => `<div class="hito-row">${dot(x.c.color)} ◆ ${esc(x.c.nombre)}: ${x.txt}</div>`).join('')}
      ${prog.map((d) => {
        const q = cantidadTxt(d.cantidad, vialDeReferencia(S, d.compoundId, sel));
        const estado = regIds.has(d.compoundId) ? '<span class="d-ok">✓</span>' : sel < hoy ? '<span class="err">no registrada</span>' : '';
        return `<div class="dose-row"><span class="d-time mono">${esc(d.horario)}</span>${dot(d.color)}<span class="d-name">${esc(d.nombre)}${d.tramo ? ` <small class="muted">${esc(d.tramo)}</small>` : ''}</span><span class="d-q mono">${esc(q.base)}</span>${estado}</div>`;
      }).join('')}
      ${reg.filter((d) => !prog.some((p) => p.compoundId === d.compoundId)).map((d) => {
        const c = S.compuestos[d.compoundId];
        return `<div class="dose-row"><span class="d-time mono">${hora(d.ts)}</span>${dot(c?.color)}<span class="d-name">${esc(c?.nombre)} <small class="muted">registrada</small></span><span class="d-q mono">${(d.mlEfectivo * 100).toFixed(1).replace('.', ',')} UI</span><span class="d-ok">✓</span></div>`;
      }).join('')}
      ${dem.length ? `<div class="sub muted">A demanda disponible: ${dem.map((d) => esc(d.nombre)).join(', ')}</div>` : ''}
      ${!prog.length && !reg.length && !h.length ? '<div class="descanso">DÍA DE DESCANSO</div>' : ''}
    </section>`;

  return `<h1>CALENDARIO</h1>
    <div class="cal-nav">
      <button class="btn ghost sm" data-a="cal-mes" data-d="-1" aria-label="Mes anterior">‹</button>
      <b class="cal-tit">${MESES[m - 1].toUpperCase()} ${y}</b>
      <button class="btn ghost sm" data-a="cal-mes" data-d="1" aria-label="Mes siguiente">›</button>
      <button class="btn ghost sm" data-a="cal-hoy">Hoy</button>
    </div>
    <div class="cal">
      ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="cal-h">${DIAS_CORTOS[d]}</div>`).join('')}
      ${celdas}
    </div>
    <div class="leyenda">${[...usados.values()].map((c) => `<span>${dot(c.color)} ${esc(c.nombre)}</span>`).join('')}
      <span class="muted"><i class="lg vacio"></i> programada · <i class="lg falta"></i> no registrada · ◆ hito de ciclo</span></div>
    ${detalle}`;
}

export const acciones = {
  'cal-dia'(el, ctx) { ctx._calDia = el.dataset.f; ctx.render(); },
  'cal-mes'(el, ctx) {
    const [y, m] = (ctx._calMes || ctx.hoy.slice(0, 7)).split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + Number(el.dataset.d), 1));
    ctx._calMes = d.toISOString().slice(0, 7);
    ctx.render();
  },
  'cal-hoy'(el, ctx) { ctx._calMes = null; ctx._calDia = null; ctx.render(); },
};
