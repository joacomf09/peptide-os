// views/resumen.js — stats, línea de tiempo de ciclos con tramos y cursor de hoy, stock proyectado.
import { sumarDias } from '../events.js';
import { estadoCiclo, ciclosDe, fechasCiclo, diasEntre } from '../plan.js';
import { protocoloVigente, protocolosDe, proyeccionStock, usosSemana } from '../agenda.js';
import { fmtMg } from '../calc.js';
import { esc, dot, badge, fechaCorta, fechaDM, item } from '../ui.js';
import { vialDeReferencia } from './comun.js';
import { estadoBadge } from './comun.js';
import { faseInfo } from './compuestos.js';

function barraCiclo(S, c, ci, hoy) {
  const f = fechasCiclo(ci);
  if (!f.finPausa) return '';
  const total = diasEntre(ci.fecha, f.finPausa);
  if (total <= 0) return '';
  const pct = (d) => Math.max(0, Math.min(100, (diasEntre(ci.fecha, d) / total) * 100));
  const onPct = pct(f.inicioPausa);
  // Segmentos de tramos (escalada) dentro del ON, según el protocolo vigente al inicio del ciclo.
  const proto = protocoloVigente(S, c.compoundId, ci.fecha) || protocolosDe(S, c.compoundId)[0];
  const cortes = (proto?.tramos || []).map((t) => ({ t, x: pct(sumarDias(ci.fecha, (t.desdeSemana - 1) * 7)) })).filter((z) => z.x < onPct);
  const segs = cortes.map((z, i) => {
    const fin = i + 1 < cortes.length ? cortes[i + 1].x : onPct;
    const op = 0.45 + (0.55 * (i + 1)) / cortes.length;
    return `<i class="seg" style="left:${z.x}%;width:${fin - z.x}%;opacity:${op}" title="${esc(z.t.nombre || '')}"></i>`;
  }).join('') || `<i class="seg" style="left:0;width:${onPct}%"></i>`;
  const cursor = hoy >= ci.fecha && hoy <= f.finPausa ? `<i class="cur" style="left:${pct(hoy)}%"></i>` : '';
  return `<div class="tl-bar">${segs}<i class="seg pausa" style="left:${onPct}%;width:${100 - onPct}%"></i>${cursor}</div>
    <div class="tl-fechas">${fechaDM(ci.fecha)} · en curso hasta el ${fechaDM(sumarDias(f.inicioPausa, -1))} · descanso hasta el ${fechaDM(sumarDias(f.finPausa, -1))}</div>`;
}

const n1 = (n) => n.toFixed(1).replace('.', ',');

// Stock (ficha p. 8): cero y desconocido son datos distintos; si el vial en uso alcanzaría más allá
// de su fecha de descarte, se muestran las dos fechas.
export function stockHtml(S, hoy, lista) {
  const con = [], sin = [];
  for (const c of lista) {
    const p = proyeccionStock(S, c.compoundId, hoy);
    if (p.mgDisponible === 0) { con.push(item({ t: esc(c.nombre), r: 'Sin existencias', rCls: 'crit', l2: 'No quedan viales sellados ni en uso dentro de su fecha de descarte', href: `#viales/${encodeURIComponent(c.compoundId)}` })); continue; }
    if (p.semanas == null) { sin.push({ c, p }); continue; }
    const vref = vialDeReferencia(S, c.compoundId, hoy);
    let revisar = '';
    if (vref?.stock?.ok && p.mgSemana > 0 && vref.fechaDescarte) {
      const finVial = sumarDias(hoy, Math.floor(vref.stock.value.mg / (p.mgSemana / 7)));
      if (finVial > vref.fechaDescarte) revisar = `<span class="crit">Revisar fechas</span> · el vial en uso alcanzaría hasta el ${fechaDM(finVial, true)}, pero su descarte es el ${fechaDM(vref.fechaDescarte, true)}`;
    }
    const tono = p.semanas < 1 ? 'crit' : '';
    con.push(item({ t: `${esc(c.nombre)} · ${fmtMg(p.mgDisponible)} mg`, r: `${n1(p.semanas)} sem`, rCls: tono,
      l2: `Alcanza hasta el ${fechaDM(p.fechaAgotamiento, true)} · ${p.nSellados} sellados + ${p.nEnUso} en uso${revisar ? `<br>${revisar}` : ''}`, href: `#viales/${encodeURIComponent(c.compoundId)}` }));
  }
  return `<div class="list">${con.join('') || item({ t: 'Nada para proyectar' })}</div>
    ${sin.length ? `<h3 style="margin-top:1rem">Sin estimación</h3><p class="hint">Hay existencias, pero no se puede calcular cuánto duran: falta una dosis en mg o en volumen con vial de referencia, o un máximo semanal.</p>
      <div class="list">${sin.map(({ c, p }) => item({ t: `${esc(c.nombre)} · ${fmtMg(p.mgDisponible)} mg`, r: 'Desconocido', rCls: 'dim', l2: esc(p.motivo || ''), href: `#compuestos/${encodeURIComponent(c.compoundId)}` })).join('')}</div>` : ''}
    <p class="hint">Consumo = dosis del tramo vigente × días por semana. Con ciclos, cuenta semanas de uso; los descansos alargan la fecha real.</p>`;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  const comps = Object.values(S.compuestos);
  if (!comps.length) return '<h1>Resumen</h1><p>Sin compuestos todavía.</p><a class="btn block" href="#compuestos">Cargar compuestos</a>';
  const por = (e) => comps.filter((c) => c.estado === e).length;
  const estados = comps.filter((c) => c.estado !== 'archivado').map((c) => ({ c, e: estadoCiclo(S, c.compoundId, hoy) }));
  const enOn = estados.filter((x) => x.e.fase === 'on').length;
  const enPausa = estados.filter((x) => x.e.fase === 'pausa' || x.e.fase === 'pausa_terminada').length;
  const dosisMes = Object.values(S.dosis).filter((d) => !d.anulada && d.ts.slice(0, 7) === hoy.slice(0, 7)).length;
  const vEnUso = Object.values(S.viales).filter((v) => v.estado === 'en_uso').length;
  const vSell = Object.values(S.viales).filter((v) => v.estado === 'sellado').length;

  const ind = (label, n, a, data = {}) => item({ t: label, r: String(n), rCls: n ? '' : 'dim', a, data, aria: `${label}: ${n}. Ver lista` });
  const grupos = `
    <h2>Compuestos</h2><div class="list">
      ${ind('Activos', por('activo'), 'ir-filtro', { f: 'activo' })}
      ${ind('Pendientes', por('pendiente'), 'ir-filtro', { f: 'pendiente' })}
      ${ind('Detenidos', por('detenido'), 'ir-filtro', { f: 'detenido' })}
      ${ind('Congelador', por('freezer'), 'ir-filtro', { f: 'freezer' })}
    </div>
    <h2>Fases</h2><div class="list">
      ${ind('En curso', enOn, 'ir-filtro', { f: 'modalidad' })}
      ${ind('En descanso', enPausa, 'ir-filtro', { f: 'modalidad' })}
    </div>
    <h2>Inventario</h2><div class="list">
      ${item({ t: 'Viales en uso', r: String(vEnUso), rCls: vEnUso ? '' : 'dim', href: '#viales' })}
      ${item({ t: 'Viales sellados', r: String(vSell), rCls: vSell ? '' : 'dim', href: '#viales' })}
      ${item({ t: 'Dosis registradas este mes', r: String(dosisMes), rCls: 'dim', href: '#eventos' })}
    </div>`;

  const orden = { activo: 0, pendiente: 1, detenido: 2, freezer: 3, archivado: 4 };
  const lista = [...comps].sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre));
  const timeline = lista.filter((c) => c.estado !== 'archivado').map((c) => {
    const e = estadoCiclo(S, c.compoundId, hoy);
    const ci = e.ciclo || null;
    const bar = ci ? barraCiclo(S, c, ci, hoy) : '';
    if (!bar) return '';
    return `<a class="tl-item" href="#compuestos/${encodeURIComponent(c.compoundId)}"><span class="t">${esc(c.nombre)}</span>${bar}</a>`;
  }).join('');

  return `<h1>Resumen</h1>${grupos}
    <h2>Existencias</h2>${stockHtml(S, hoy, lista.filter((c) => c.estado === 'activo' || c.estado === 'pendiente'))}
    ${timeline ? `<h2>Línea de tiempo</h2><div class="tl">${timeline}</div>` : ''}`;
}

export const acciones = {
  'ir-filtro'(el, ctx) { ctx._filtroComp = el.dataset.f; ctx.nav('#compuestos'); },
};
