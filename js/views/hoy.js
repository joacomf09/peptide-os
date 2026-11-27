// views/hoy.js — HOY + rutina de los próximos días + a demanda + ciclos en curso + respaldo.
import { DIAS_LARGOS, MESES } from '../engine.js';
import { sumarDias } from '../events.js';
import { dosisProgramadas, aDemanda, dosisRegistradas, alertasTodas, estadoRespaldo } from '../agenda.js';
import { estadoCiclo } from '../plan.js';
import { esc, dot, badge } from '../ui.js';
import { vialDeReferencia, cantidadTxt } from './comun.js';
import { avisosHtml, faseInfo } from './compuestos.js';

const DIAS_RUTINA = 7;

export function fechaLarga(f) {
  const d = new Date(`${f}T12:00:00`);
  return `${DIAS_LARGOS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`;
}

function hora(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function filaDosis(S, hoy, d, { esHoy }) {
  const vial = vialDeReferencia(S, d.compoundId, hoy);
  const q = cantidadTxt(d.cantidad, vial);
  const confl = d.conflictos.filter((x) => esHoy ? true : x.tipo === 'programada');
  return `<div class="dose-row ${d.hecha ? 'hecha' : ''}">
    <span class="d-time mono">${esc(d.horario)}</span>
    ${dot(d.color)}
    <span class="d-name"><b>${esc(d.nombre)}</b>${d.tramo ? `<small class="muted"> · ${esc(d.tramo)} · sem ${d.semana}</small>` : `<small class="muted"> · sem ${d.semana}</small>`}
      ${confl.length ? `<small class="err">⛔ no combinar con ${confl.map((x) => esc(x.nombre)).join(', ')}</small>` : ''}</span>
    <span class="d-q mono"><b>${esc(q.base)}</b>${q.eq ? `<small class="muted">${esc(q.eq)}</small>` : ''}</span>
    ${esHoy ? (d.hecha
      ? `<span class="d-ok">✓ ${d.dosisHechas.map((x) => hora(x.ts)).join(', ')}</span>`
      : `<button class="btn sm" data-a="hoy-registrar" data-cid="${d.compoundId}" data-amount="${d.cantidad.amount}" data-unit="${d.cantidad.unit}">Registrar</button>`) : ''}
  </div>`;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  if (!Object.keys(S.compuestos).length) {
    return `<h1>HOY</h1><div class="card blk"><p class="big">Empecemos</p>
      <p>La app arranca vacía: no trae protocolos. Cargá tus compuestos o importá un archivo de datos.</p>
      <div class="acts"><a class="btn" href="#compuestos">Cargar compuestos</a><a class="btn ghost" href="#ajustes">Importar</a></div></div>`;
  }
  const resp = estadoRespaldo(S, hoy);
  const avisos = alertasTodas(S, hoy);
  const prog = dosisProgramadas(S, hoy);
  const dem = aDemanda(S, hoy);
  const progIds = new Set(prog.map((p) => p.compoundId).concat(dem.map((d) => d.compoundId)));
  const extras = dosisRegistradas(S, hoy).filter((d) => !progIds.has(d.compoundId));
  const hechas = prog.filter((p) => p.hecha).length;

  const ciclos = Object.values(S.compuestos)
    .filter((c) => c.estado === 'activo' || c.estado === 'pendiente')
    .map((c) => ({ c, e: estadoCiclo(S, c.compoundId, hoy) }))
    .filter((x) => x.e.fase !== 'sin_ciclo');

  const proximos = [];
  for (let i = 1; i < DIAS_RUTINA; i++) {
    const f = sumarDias(hoy, i);
    proximos.push({ f, prog: dosisProgramadas(S, f) });
  }

  return `
    ${resp.nivel !== 'ok' && !ctx._respaldoCerrado ? `<div class="banner ${resp.nivel === 'rojo' ? 'rojo' : 'ambar'}">
      <span>${resp.dias == null ? 'Nunca respaldaste tus datos.' : `Último respaldo hace ${resp.dias} días.`} Si se borra la app, se pierde todo.</span>
      <button class="btn sm" data-a="respaldar">Respaldar</button>
      <button class="x" data-a="hoy-cerrar-respaldo" aria-label="Cerrar">×</button></div>` : ''}
    <div class="hoy-head"><h1>HOY</h1><span class="muted">${fechaLarga(hoy)}</span>
      ${prog.length ? `<span class="sp"></span>${badge(`${hechas}/${prog.length} HECHAS`, hechas === prog.length ? 'green' : 'yellow')}` : ''}</div>
    ${avisosHtml(avisos)}
    <section class="card dia hoy">
      ${prog.length ? prog.map((d) => filaDosis(S, hoy, d, { esHoy: true })).join('') : '<div class="descanso">DÍA DE DESCANSO</div>'}
      ${extras.length ? `<div class="sub muted">Registradas fuera de la agenda: ${extras.map((d) => `${esc(S.compuestos[d.compoundId]?.nombre)} ${hora(d.ts)}`).join(' · ')}</div>` : ''}
    </section>
    ${dem.length ? `<h2>A DEMANDA</h2><div class="grid-dem">${dem.map((d) => {
      const vial = vialDeReferencia(S, d.compoundId, hoy);
      const q = cantidadTxt(d.cantidad, vial);
      const confl = d.conflictos;
      return `<div class="card dem">
        <div class="row">${dot(d.color)}<b>${esc(d.nombre)}</b><span class="sp"></span>${d.max != null ? badge(`${d.usos}/${d.max} SEM`, d.agotado ? 'red' : 'muted') : badge(`${d.usos} SEM`, 'muted')}</div>
        <div class="mono">${esc(q.base)}${q.eq ? ` <span class="muted">(${esc(q.eq)})</span>` : ''}</div>
        ${confl.length ? `<div class="err small">⛔ hoy: ${confl.map((x) => `${esc(x.nombre)} (${x.tipo})`).join(', ')}</div>` : ''}
        ${d.agotado ? '<div class="err small">Llegaste al máximo semanal que definiste.</div>' : ''}
        <div class="acts"><button class="btn sm ${d.agotado || confl.length ? 'ghost danger' : ''}" data-a="hoy-registrar" data-cid="${d.compoundId}" data-amount="${d.cantidad.amount}" data-unit="${d.cantidad.unit}">${d.hoy ? 'Registrar otra' : 'Registrar'}</button></div>
      </div>`;
    }).join('')}</div>` : ''}
    ${ciclos.length ? `<h2>CICLOS</h2><div class="chips">${ciclos.map(({ c, e }) => {
      const f = faseInfo(e);
      return `<a class="chip" href="#compuestos/${c.compoundId}">${dot(c.color)}<span>${esc(c.nombre)}</span>${badge(f.txt, f.tono)}</a>`;
    }).join('')}</div>` : ''}
    <h2>PRÓXIMOS DÍAS</h2>
    ${proximos.map(({ f, prog: p }) => `<section class="card dia">
      <div class="dia-head"><b>${fechaLarga(f)}</b></div>
      ${p.length ? p.map((d) => filaDosis(S, hoy, d, { esHoy: false })).join('') : '<div class="descanso">DÍA DE DESCANSO</div>'}
    </section>`).join('')}`;
}

export const acciones = {
  'hoy-registrar'(el, ctx) {
    ctx._prefill = { compoundId: el.dataset.cid, amount: el.dataset.amount, unit: el.dataset.unit };
    ctx.nav('#registrar');
  },
  'hoy-cerrar-respaldo'(el, ctx) { ctx._respaldoCerrado = true; el.closest('.banner')?.remove(); },
};
