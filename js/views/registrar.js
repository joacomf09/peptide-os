// views/registrar.js — formulario de DOSE con la aritmética visible + últimas dosis + anulación.
import { UNIDADES, JERINGAS, DEFAULTS, sitiosDeVia } from '../engine.js';
import { registrarDosis, anularDosis, isoLocal } from '../events.js';
import { calcularDosis, aNumero, fmtMl, fmtUi, fmtMcg } from '../calc.js';
import { ajuste } from '../reducer.js';
import { diasEntre } from '../plan.js';
import { conflictos, protocoloVigente, usosSemana, fechaDeTs } from '../agenda.js';
import { vialDeReferencia, alertasCompuestoHtml } from './comun.js';
import { esc, dot, fechaHora, numInput, formObj } from '../ui.js';

function vialesEnUso(S) {
  return Object.values(S.viales).filter((v) => v.estado === 'en_uso')
    .sort((a, b) => (S.compuestos[a.compoundId]?.nombre || '').localeCompare(S.compuestos[b.compoundId]?.nombre || '') || (a.fechaReconst || '').localeCompare(b.fechaReconst || ''));
}

// Sitios ordenados: primero el menos reciente (sugerido). Si la ficha tiene sitios habituales, solo esos.
export function sitiosOrdenados(S, comp, hoy) {
  const todos = sitiosDeVia(comp.via);
  const hab = comp.ficha?.sitiosHabituales?.length ? comp.ficha.sitiosHabituales.filter((k) => todos[k]) : Object.keys(todos);
  const uso = S.sitiosUso[comp.via] || {};
  return hab.map((k) => ({ k, label: todos[k], last: uso[k] || null, dias: uso[k] ? diasEntre(uso[k].slice(0, 10), hoy) : null }))
    .sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0) || (a.last || '').localeCompare(b.last || ''));
}

const ahoraLocal = () => isoLocal().slice(0, 16);
const unidades0 = (v) => Object.entries(UNIDADES).filter(([k]) => k !== 'puff' || v.mlPorPuff);

// Advertencias que bloquean hasta un segundo toque: regla "no combinar" y máximo semanal.
function bloqueos(ctx, d) {
  const fecha = d.ts ? fechaDeTs(isoLocal(new Date(d.ts))) : ctx.hoy;
  const out = conflictos(ctx.S, d.c.compoundId, fecha).map((x) => `Ya registraste ${x.nombre} ese día: tu regla dice no combinarlos.`);
  const pr = protocoloVigente(ctx.S, d.c.compoundId, fecha);
  if (pr?.maxPorSemana != null) {
    const u = usosSemana(ctx.S, d.c.compoundId, fecha);
    if (u >= pr.maxPorSemana) out.push(`Ya van ${u} esta semana; tu máximo es ${pr.maxPorSemana}.`);
  }
  return out;
}

export function render(ctx) {
  const { S } = ctx;
  const vs = vialesEnUso(S);
  const pf = ctx._prefill; ctx._prefill = null;
  let aviso = '';
  if (pf) {
    const ref = vialDeReferencia(S, pf.compoundId, ctx.hoy);
    if (ref) ctx._vialSel = ref.vialId;
    else aviso = `<div class="aviso rojo"><span>No hay vial en uso de ${esc(S.compuestos[pf.compoundId]?.nombre)}. Reconstituí uno primero.</span><a class="lnk" href="#viales">Viales</a></div>`;
    ctx._pfCantidad = ref ? { amount: pf.amount, unit: pf.unit } : null;
  }
  const elegido = ctx._vialSel && S.viales[ctx._vialSel]?.estado === 'en_uso' ? ctx._vialSel : vs[0]?.vialId;
  const seqDe = (d) => S.porId[d.eventId]?.seq ?? 0;
  const dosis = Object.values(S.dosis).sort((a, b) => (Date.parse(b.ts) - Date.parse(a.ts)) || seqDe(b) - seqDe(a)).slice(0, 20);
  return `<h1>REGISTRAR</h1>
    ${aviso}
    ${vs.length ? formDosis(ctx, vs, elegido) : '<p class="muted">No hay viales en uso. Reconstituí uno en Viales.</p><a class="btn" href="#viales">Ir a viales</a>'}
    <h2>ÚLTIMAS DOSIS</h2>
    ${dosis.length ? `<div class="lista">${dosis.map((d) => {
      const c = S.compuestos[d.compoundId];
      const sitio = d.sitio ? sitiosDeVia(d.via)[d.sitio] : '';
      return `<div class="card dosis ${d.anulada ? 'anulada' : ''}">
        <div class="row">${dot(c?.color)}<b>${esc(c?.nombre)}</b><span class="sp"></span><span class="mono muted">${fechaHora(d.ts)}</span></div>
        <div class="mono">${fmtUi(d.mlEfectivo * 100)} UI · ${fmtMl(d.mlEfectivo)} mL · ${fmtMcg(d.mcgEfectivo)} mcg${sitio ? ` · ${esc(sitio)}` : ''}</div>
        ${d.anulada ? `<div class="hint">Anulada: ${esc(d.motivoAnulacion)}</div>` : `<div class="acts"><button class="btn sm ghost danger" data-a="dosis-anular-form" data-eid="${d.eventId}">Anular</button></div>`}
      </div>`;
    }).join('')}</div>` : '<p class="muted">Sin dosis registradas.</p>'}`;
}

function formDosis(ctx, vs, vid) {
  const { S, hoy } = ctx;
  const v = S.viales[vid];
  const c = S.compuestos[v.compoundId];
  const sitios = sitiosOrdenados(S, c, hoy);
  const rot = S.settings.rotacionDias?.[c.via] ?? DEFAULTS.rotacionDias[c.via]?.value ?? 0;
  const unidades = unidades0(v);
  const pfq = ctx._pfCantidad && unidades0(v).some(([k]) => k === ctx._pfCantidad.unit) ? ctx._pfCantidad : null;
  ctx._pfCantidad = null;
  const unidadDef = pfq?.unit || (c.via === 'nasal' && v.mlPorPuff ? 'puff' : 'UI_U100');
  const jer = ajuste(S, 'jeringaDefault').value;
  return `<form class="form card" data-live="dosis-prev" data-vid="${vid}">
    <label>Vial<select name="vialId" data-change="dosis-vial">${vs.map((x) => {
      const cc = S.compuestos[x.compoundId];
      return `<option value="${x.vialId}" ${x.vialId === vid ? 'selected' : ''}>${esc(cc?.nombre)} · ${String(x.concentracionMgMl.toFixed(4)).replace(/\.?0+$/, '').replace('.', ',')} mg/mL · #${x.vialId.slice(0, 4)}</option>`;
    }).join('')}</select></label>
    ${alertasCompuestoHtml(c)}
    <div class="grid2"><label>Cantidad${numInput('amount', pfq ? String(pfq.amount).replace('.', ',') : '', 'autofocus')}</label>
      <label>Unidad<select name="unit">${unidades.map(([k, u]) => `<option value="${k}" ${k === unidadDef ? 'selected' : ''}>${u.label}</option>`).join('')}</select></label></div>
    ${c.via === 'sc' ? `<label>Jeringa<select name="jeringa">${Object.entries(JERINGAS).map(([k, j]) => `<option value="${k}" ${k === jer ? 'selected' : ''}>${j.label}</option>`).join('')}</select></label>` : ''}
    ${sitios.length ? `<label>Sitio<select name="sitio">${sitios.map((s, i) => {
      const enDescanso = rot > 0 && s.dias != null && s.dias < rot;
      return `<option value="${s.k}" ${i === 0 ? 'selected' : ''}>${i === 0 ? '★ ' : ''}${esc(s.label)} · ${s.dias == null ? 'sin uso' : `hace ${s.dias} d`}${enDescanso ? ' (en descanso)' : ''}</option>`;
    }).join('')}</select></label>` : ''}
    <label>Fecha y hora<input name="ts" type="datetime-local" value="${ahoraLocal()}"></label>
    <label>Notas<input name="notas" autocomplete="off"></label>
    <div class="cuenta mono" id="prev-dosis">Ingresá la cantidad.</div>
    <button class="btn" data-a="dosis-registrar" id="btn-dosis" disabled>Registrar dosis</button>
  </form>`;
}

function leer(form, ctx) {
  const o = formObj(form);
  const v = ctx.S.viales[o.vialId];
  const c = ctx.S.compuestos[v.compoundId];
  return { v, c, cantidad: { amount: aNumero(o.amount), unit: o.unit }, jeringa: o.jeringa || null, sitio: o.sitio || null, ts: o.ts, notas: o.notas || '' };
}

export const acciones = {
  'dosis-vial'(el, ctx) { ctx._vialSel = el.value; ctx.render(); },
  'dosis-prev'(form, ctx) {
    const d = leer(form, ctx);
    const out = document.getElementById('prev-dosis');
    const btn = document.getElementById('btn-dosis');
    if (!String(formObj(form).amount || '').trim()) { out.textContent = 'Ingresá la cantidad.'; btn.disabled = true; return; }
    const r = calcularDosis({ cantidad: d.cantidad, vial: d.v, jeringa: d.jeringa });
    if (!r.ok) { out.innerHTML = `<span class="err">${esc(r.error)}</span>`; btn.disabled = true; return; }
    const s = d.v.stock?.ok ? d.v.stock.value : null;
    const sobra = s ? s.mL - r.value.mL : null;
    out.innerHTML = `${esc(r.value.cuenta)}${r.value.avisos.map((a) => `<div class="warn">⚠ ${esc(a)}</div>`).join('')}
      ${sobra != null ? `<div class="${sobra < 0 ? 'warn' : 'muted'}">Stock después: ${fmtMl(Math.max(0, sobra))} mL${sobra < 0 ? ' — supera lo que queda en el vial' : ''}</div>` : ''}`;
    const bl = bloqueos(ctx, d);
    if (bl.length) out.innerHTML += bl.map((b) => `<div class="err">⛔ ${esc(b)}</div>`).join('');
    form.dataset.bloqueos = bl.length;
    form.dataset.ok = '';
    btn.textContent = 'Registrar dosis';
    btn.classList.toggle('danger', bl.length > 0);
    btn.disabled = false;
  },
  async 'dosis-registrar'(el, ctx) {
    const form = el.closest('form');
    const d = leer(form, ctx);
    const ts = d.ts ? isoLocal(new Date(d.ts)) : undefined;
    if (Number(form.dataset.bloqueos) > 0 && form.dataset.ok !== '1') {
      form.dataset.ok = '1';
      el.textContent = 'Registrar igual (segundo toque)';
      return;
    }
    await ctx.emit(registrarDosis(d.v, { cantidad: d.cantidad, via: d.c.via, sitio: d.sitio, jeringa: d.jeringa, notas: d.notas }, { ts }));
    ctx.toast(`Dosis de ${d.c.nombre} registrada`);
  },
  'dosis-anular-form'(el, ctx) {
    ctx.modal(`<h2>ANULAR DOSIS</h2><p class="hint">No se borra: queda tachada en el log y sale de todos los cálculos.</p>
      <form class="form" data-eid="${el.dataset.eid}"><label>Motivo (obligatorio)<input name="motivo" required autocomplete="off"></label>
      <button class="btn danger" data-a="dosis-anular">Anular</button></form>`);
  },
  async 'dosis-anular'(el, ctx) {
    const form = el.closest('form');
    const { motivo } = formObj(form);
    if (!motivo?.trim()) throw new Error('el motivo es obligatorio');
    await ctx.emit(anularDosis(form.dataset.eid, motivo));
    ctx.cerrarModal();
    ctx.toast('Dosis anulada');
  },
};

// Si la cantidad vino precargada (desde Hoy), muestra la cuenta sin esperar a que se tipee.
export function montar(main, ctx) {
  const f = main.querySelector('form[data-live="dosis-prev"]');
  if (f && f.elements.amount?.value) acciones['dosis-prev'](f, ctx);
}
