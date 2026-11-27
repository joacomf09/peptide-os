// views/resumen.js — stats, línea de tiempo de ciclos con tramos y cursor de hoy, stock proyectado.
import { sumarDias } from '../events.js';
import { estadoCiclo, ciclosDe, fechasCiclo, diasEntre } from '../plan.js';
import { protocoloVigente, protocolosDe, proyeccionStock, usosSemana } from '../agenda.js';
import { fmtMg } from '../calc.js';
import { esc, dot, badge, fechaCorta } from '../ui.js';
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
    return `<i class="seg" style="left:${z.x}%;width:${fin - z.x}%;background:${esc(c.color)};opacity:${op}" title="${esc(z.t.nombre || '')}"></i>`;
  }).join('') || `<i class="seg" style="left:0;width:${onPct}%;background:${esc(c.color)}"></i>`;
  const cursor = hoy >= ci.fecha && hoy <= f.finPausa ? `<i class="cur" style="left:${pct(hoy)}%"></i>` : '';
  return `<div class="tl-bar">${segs}<i class="seg pausa" style="left:${onPct}%;width:${100 - onPct}%"></i>${cursor}</div>
    <div class="tl-fechas mono muted">${fechaCorta(ci.fecha)} → ON hasta ${fechaCorta(sumarDias(f.inicioPausa, -1))} → pausa hasta ${fechaCorta(sumarDias(f.finPausa, -1))}</div>`;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  const comps = Object.values(S.compuestos);
  if (!comps.length) return '<h1>RESUMEN</h1><p class="muted">Sin compuestos todavía.</p>';
  const por = (e) => comps.filter((c) => c.estado === e).length;
  const estados = comps.map((c) => ({ c, e: estadoCiclo(S, c.compoundId, hoy) }));
  const enOn = estados.filter((x) => x.e.fase === 'on').length;
  const enPausa = estados.filter((x) => x.e.fase === 'pausa').length;
  const finUltimo = estados.filter((x) => x.e.finPausa && x.e.finPausa > hoy).map((x) => x.e.finPausa).sort().pop();
  const dosisMes = Object.values(S.dosis).filter((d) => !d.anulada && d.ts.slice(0, 7) === hoy.slice(0, 7)).length;

  const stats = [
    ['ACTIVOS', por('activo'), 'green'], ['PENDIENTES', por('pendiente'), 'yellow'], ['FREEZER', por('freezer'), 'blue'],
    ['EN ON', enOn, 'green'], ['EN PAUSA', enPausa, 'blue'], ['DÍAS HASTA FIN', finUltimo ? diasEntre(hoy, finUltimo) : '—', 'text'],
    ['DOSIS ESTE MES', dosisMes, 'text'], ['VIALES EN USO', Object.values(S.viales).filter((v) => v.estado === 'en_uso').length, 'text'],
    ['SELLADOS', Object.values(S.viales).filter((v) => v.estado === 'sellado').length, 'text'],
  ];

  const orden = { activo: 0, pendiente: 1, freezer: 2, archivado: 3 };
  const lista = [...comps].sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre));

  const timeline = lista.filter((c) => c.estado !== 'archivado').map((c) => {
    const e = estadoCiclo(S, c.compoundId, hoy);
    const f = faseInfo(e);
    const ci = ciclosDe(S, c.compoundId).at(-1);
    const proto = protocoloVigente(S, c.compoundId, hoy);
    const protoTxt = proto ? (proto.modo === 'demanda'
      ? `a demanda${proto.maxPorSemana ? ` · ${usosSemana(S, c.compoundId, hoy)}/${proto.maxPorSemana} esta semana` : ''}`
      : `${proto.tramos.length} tramo${proto.tramos.length > 1 ? 's' : ''} · ${proto.diasSemana.length} días/sem · ${proto.horario}`) : 'sin protocolo';
    return `<a class="tl-item" href="#compuestos/${c.compoundId}">
      <div class="row">${dot(c.color)}<b>${esc(c.nombre)}</b><span class="sp"></span>${estadoBadge(c.estado)} ${e.fase !== 'sin_ciclo' ? badge(f.txt, f.tono) : ''}</div>
      <div class="meta mono">${esc(protoTxt)}</div>
      ${ci ? barraCiclo(S, c, ci, hoy) : ''}
    </a>`;
  }).join('');

  const stock = lista.filter((c) => c.estado === 'activo' || c.estado === 'pendiente').map((c) => {
    const p = proyeccionStock(S, c.compoundId, hoy);
    const sem = p.semanas;
    const tono = sem == null ? 'muted' : sem < 1 ? 'red' : sem < (S.settings.alertaStockSemanas ?? 3) ? 'yellow' : 'green';
    return `<tr><td>${dot(c.color)} ${esc(c.nombre)}</td>
      <td class="mono">${fmtMg(p.mgDisponible)} mg<small class="muted"> · ${p.nSellados}+${p.nEnUso}</small></td>
      <td class="mono">${sem == null ? `<small class="muted">${esc(p.motivo || '—')}</small>` : badge(`${sem.toFixed(1).replace('.', ',')} SEM`, tono)}</td>
      <td class="mono">${p.fechaAgotamiento ? fechaCorta(p.fechaAgotamiento) : '—'}</td></tr>`;
  }).join('');

  return `<h1>RESUMEN</h1>
    <div class="stats9">${stats.map(([l, v, t]) => `<div class="st"><b class="${t}">${v}</b><span>${l}</span></div>`).join('')}</div>
    <h2>LÍNEA DE TIEMPO</h2>
    <div class="card tl">${timeline}</div>
    <h2>STOCK PROYECTADO</h2>
    <div class="card"><table class="tabla"><thead><tr><th>Compuesto</th><th>Disponible</th><th>Alcanza</th><th>Se agota</th></tr></thead><tbody>${stock}</tbody></table>
    <p class="hint">Disponible = mg de los viales sellados + lo que queda en los viales en uso (el número chico es sellados+en uso). Consumo = dosis del tramo vigente × días por semana. Con ciclos, cuenta semanas de ON.</p></div>`;
}

export const acciones = {};
