// views/calendario.js — Calendario (ficha de rediseño p. 6).
// Mes con flechas accesibles, botón Hoy y filtro por compuesto. Marcas: un punto por entrada con
// horario (hasta tres; si hay más, el total), línea vertical = cambio de fase. Lo "a demanda" no
// entra en el recuento. Debajo, el detalle del día. Con menos de 308 px útiles: agenda vertical.
import { MESES, DIAS_LARGOS } from '../engine.js';
import { dosisProgramadas, dosisRegistradas, aDemanda } from '../agenda.js';
import { cambiosDeFase } from '../plan.js';
import { esc, item } from '../ui.js';
import { filaAgenda } from './hoy.js';
import { avisos } from '../avisos.js';

const p2 = (n) => String(n).padStart(2, '0');
const dow = (f) => new Date(`${f}T12:00:00`).getDay();

function diasDelMes(y, m) { // m: 1-12
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${y}-${p2(m)}-${p2(i + 1)}`);
}

function datosDia(S, f, filtro) {
  const ok = (id) => !filtro || id === filtro;
  return {
    prog: dosisProgramadas(S, f).filter((d) => ok(d.compoundId)),
    cambios: cambiosDeFase(S, f, f).filter((c) => ok(c.compoundId)),
  };
}

function ariaDia(f, d, hoy, sel) {
  const base = `${DIAS_LARGOS[dow(f)]} ${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1].toLowerCase()}`;
  const tot = d.prog.length ? `${d.prog.length} entrada${d.prog.length > 1 ? 's' : ''}` : 'sin entradas';
  return [base, f === hoy ? 'hoy' : '', sel ? 'seleccionado' : '', tot, d.cambios.length ? 'cambio de fase' : ''].filter(Boolean).join(', ');
}

// Agenda vertical cuando el ancho útil no alcanza para 7 columnas de 44 px (escala con el tamaño de texto).
const compacto = () => {
  if (typeof window === 'undefined') return false;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const m = document.getElementById('main');
  const cs = m && getComputedStyle(m);
  const util = m ? m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : window.innerWidth - 40;
  return util < Math.max(308, 7 * 2.75 * rem);
};

export function render(ctx) {
  const { S, hoy } = ctx;
  const mesSel = ctx._calMes || hoy.slice(0, 7);
  const [y, m] = mesSel.split('-').map(Number);
  const sel = ctx._calDia && ctx._calDia.startsWith(mesSel) ? ctx._calDia : (hoy.startsWith(mesSel) ? hoy : `${mesSel}-01`);
  const filtro = ctx._calFiltro && S.compuestos[ctx._calFiltro] ? ctx._calFiltro : '';
  const dias = diasDelMes(y, m);
  const comps = Object.values(S.compuestos).filter((c) => c.estado !== 'archivado').sort((a, b) => a.nombre.localeCompare(b.nombre));

  const cabecera = `<div class="cal-head"><h1>${MESES[m - 1]}</h1>
      <div class="cal-nav"><button data-a="cal-mes" data-d="-1" aria-label="Mes anterior">‹</button><span class="yr">${y}</span><button data-a="cal-mes" data-d="1" aria-label="Mes siguiente">›</button></div></div>
    <div class="cal-tools">
      <select data-change="cal-filtro" aria-label="Filtrar por compuesto"><option value="">Todos los compuestos</option>${comps.map((c) => `<option value="${esc(c.compoundId)}" ${filtro === c.compoundId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>
      <button class="btn sm ghost" data-a="cal-hoy">Hoy</button>
    </div>`;

  let cuerpo;
  if (compacto()) {
    cuerpo = `<p class="leyenda">Vista de agenda: el ancho no alcanza para la grilla del mes.</p><div class="list">${dias.map((f) => {
      const d = datosDia(S, f, filtro);
      if (!d.prog.length && !d.cambios.length) return '';
      const l2 = [...d.prog.map((x) => `${x.horario} ${esc(x.nombre)}`), ...d.cambios.map((x) => `${esc(x.nombre)}: ${x.tipo === 'inicio_on' ? 'día 1' : 'inicia descanso'}`)].join(' · ');
      return item({ t: `${DIAS_LARGOS[dow(f)].slice(0, 3)} ${Number(f.slice(8))}${f === hoy ? ' · hoy' : ''}`, r: d.prog.length ? `${d.prog.length} horario${d.prog.length > 1 ? 's' : ''}` : 'Cambio de fase', rCls: d.prog.length ? '' : 'dim', l2, a: 'cal-dia', data: { f }, aria: ariaDia(f, d, hoy, f === sel) });
    }).join('') || item({ t: 'Sin entradas este mes' })}</div>`;
  } else {
    const offset = (dow(dias[0]) + 6) % 7;
    const celdas = Array.from({ length: offset }, () => '<span class="cal-d otro" aria-hidden="true"></span>').join('') + dias.map((f) => {
      const d = datosDia(S, f, filtro);
      const n = d.prog.length;
      const marcas = n === 0 ? '' : n <= 3 ? '<i></i>'.repeat(n) : `${n}`;
      return `<button class="cal-d ${f === hoy ? 'hoy' : ''} ${f === sel ? 'sel' : ''}" data-a="cal-dia" data-f="${f}" aria-label="${esc(ariaDia(f, d, hoy, f === sel))}"${f === sel ? ' aria-pressed="true"' : ''}>
        <span class="n">${Number(f.slice(8))}${d.cambios.length ? '<i class="fase" aria-hidden="true"></i>' : ''}</span>
        <span class="pts" aria-hidden="true">${marcas}</span></button>`;
    }).join('');
    cuerpo = `<div class="cal" aria-label="${MESES[m - 1]} ${y}">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<span class="cal-h" aria-hidden="true">${x}</span>`).join('')}${celdas}</div>
      <p class="leyenda">Cada marca indica una entrada con horario; con más de tres se muestra el total. La línea vertical señala un cambio de fase. Lo que es a demanda no se cuenta.</p>`;
  }

  const d = datosDia(S, sel, filtro);
  const { notas } = avisos(S, hoy);
  const dem = aDemanda(S, sel).filter((x) => !filtro || x.compoundId === filtro);
  const progIds = new Set(d.prog.map((x) => x.compoundId));
  const extras = dosisRegistradas(S, sel).filter((x) => !progIds.has(x.compoundId) && (!filtro || x.compoundId === filtro));
  const hora = (ts) => { const t = new Date(ts); return `${p2(t.getHours())}:${p2(t.getMinutes())}`; };
  const detalle = `<div class="head-row"><h2>${DIAS_LARGOS[dow(sel)]} ${Number(sel.slice(8))}</h2>${sel === hoy ? '<span class="badge">Hoy</span>' : '<button class="lnk" data-a="cal-hoy">Ir a hoy</button>'}</div>
    <div class="list">
      ${d.prog.map((x) => filaAgenda(S, hoy, x, sel === hoy ? notas[x.compoundId] : [])).join('')}
      ${d.cambios.map((x) => item({ t: esc(x.nombre), r: x.tipo === 'inicio_on' ? 'Día 1 del ciclo' : 'Inicia el descanso', l2: x.tipo === 'inicio_on' ? 'Cambio de fase' : `Cambio de fase · ${x.estado.plan?.pausaDias ?? '?'} días de descanso`, href: `#compuestos/${encodeURIComponent(x.compoundId)}` })).join('')}
      ${extras.map((x) => item({ t: esc(S.compuestos[x.compoundId]?.nombre || '?'), r: hora(x.ts), rCls: 'dim', l2: 'Registrada' })).join('')}
      ${!d.prog.length && !d.cambios.length && !extras.length ? item({ t: 'Sin horarios', l2: 'No hay entradas con horario este día.' }) : ''}
    </div>
    ${dem.length ? `<h2>A demanda</h2><div class="list">${dem.map((x) => item({ t: esc(x.nombre), r: x.max != null ? `${x.usos} de ${x.max} esa semana` : `${x.usos} esa semana`, rCls: x.agotado ? 'crit' : 'dim', l2: `Estado: ${esc(S.compuestos[x.compoundId].estado)}`, href: `#compuestos/${encodeURIComponent(x.compoundId)}` })).join('')}</div>` : ''}`;

  return cabecera + cuerpo + detalle;
}

let resizeOn = false;
export function montar(main, ctx) {
  if (resizeOn) return;
  resizeOn = true;
  let prev = compacto();
  window.addEventListener('resize', () => { const c = compacto(); if (c !== prev) { prev = c; if (ctx.ruta.vista === 'calendario') ctx.render(); } });
}

export const acciones = {
  'cal-dia'(el, ctx) { ctx._calDia = el.dataset.f; ctx._calMes = el.dataset.f.slice(0, 7); ctx.render(); },
  'cal-mes'(el, ctx) {
    const [y, m] = (ctx._calMes || ctx.hoy.slice(0, 7)).split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + Number(el.dataset.d), 1));
    ctx._calMes = d.toISOString().slice(0, 7);
    ctx._calDia = null;
    ctx.render();
  },
  'cal-hoy'(el, ctx) { ctx._calMes = null; ctx._calDia = null; ctx.render(); },
  'cal-filtro'(el, ctx) { ctx._calFiltro = el.value || null; ctx.render(); },
};
