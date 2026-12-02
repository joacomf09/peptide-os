// views/viales.js — inventario: sellados / en uso / descartados; reconstitución, corrección, descarte.
import { SOLVENTES, MOTIVOS_DESCARTE } from '../engine.js';
import { agregarVial, reconstituirVial, corregirVial, descartarVial, nuevoVial, sumarDias } from '../events.js';
import { ajuste } from '../reducer.js';
import { concentracion, sumarSolventes, mcgPorPuff, fmtMg, fmtMl, fmtMl3, fmtMcg, aNumero } from '../calc.js';
import { diasEntre } from '../plan.js';
import { esc, dot, badge, fechaCorta, numInput, formObj, copiar } from '../ui.js';
import { chipEdadVial } from './comun.js';
import { vialesEnUso } from '../plan.js';

const UBIC = { heladera: 'Heladera', freezer: 'Freezer', ambiente: 'Ambiente' };

function estadoVial(v, hoy, umbral) {
  if (v.estado === 'descartado') return { txt: `DESCARTADO · ${MOTIVOS_DESCARTE[v.descarte?.motivo] || ''}`, tono: 'muted' };
  if (v.estado === 'sellado') {
    if (v.vencimiento && v.vencimiento <= hoy) return { txt: 'SELLADO · VENCIDO', tono: 'red' };
    return { txt: `SELLADO · ${UBIC[v.ubicacion] || v.ubicacion}`, tono: 'muted' };
  }
  if (v.stock?.ok && v.stock.value.sobregiro) return { txt: 'SOBREGIRO', tono: 'red' };
  if (v.fechaDescarte && v.fechaDescarte <= hoy) return { txt: 'DESCARTAR', tono: 'red' };
  if (v.fechaDescarte && diasEntre(hoy, v.fechaDescarte) <= umbral) return { txt: `VENCE EN ${diasEntre(hoy, v.fechaDescarte)} D`, tono: 'yellow' };
  return { txt: 'EN USO', tono: 'green' };
}

export function etiqueta(S, v) {
  const c = S.compuestos[v.compoundId];
  return `${c?.nombre ?? '?'} · ${fmtMg(v.concentracionMgMl)} mg/mL · Rec ${fechaCorta(v.fechaReconst)} · Desc ${fechaCorta(v.fechaDescarte)}`;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  const umbral = ajuste(S, 'alertaVencimientoDias').value;
  const comps = Object.values(S.compuestos).sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!comps.length) return '<h1>VIALES</h1><p class="muted">Primero cargá un compuesto.</p><a class="btn" href="#compuestos">Ir a compuestos</a>';
  const grupos = comps.map((c) => {
    const vs = Object.values(S.viales).filter((v) => v.compoundId === c.compoundId);
    if (!vs.length) return '';
    const orden = { en_uso: 0, sellado: 1, descartado: 2 };
    vs.sort((a, b) => orden[a.estado] - orden[b.estado] || (a.ingreso || '').localeCompare(b.ingreso || ''));
    const activos = vs.filter((v) => v.estado !== 'descartado');
    const desc = vs.filter((v) => v.estado === 'descartado');
    return `<section class="grupo"><h2>${dot(c.color)} ${esc(c.nombre)} <span class="muted mono">${vs.filter((v) => v.estado === 'sellado').length} sellados · ${vs.filter((v) => v.estado === 'en_uso').length} en uso</span></h2>
      ${activos.map((v) => cardVial(S, v, hoy, umbral)).join('')}
      ${desc.length ? `<details class="desc"><summary class="muted">${desc.length} descartados</summary>${desc.map((v) => cardVial(S, v, hoy, umbral)).join('')}</details>` : ''}
    </section>`;
  }).join('');
  return `<h1>VIALES</h1>
    <details class="card form-wrap"><summary>+ Ingresar viales</summary>
      <form class="form">
        <label>Compuesto<select name="compoundId">${comps.map((c) => `<option value="${c.compoundId}">${esc(c.nombre)}</option>`).join('')}</select></label>
        <div class="grid2"><label>mg por vial${numInput('mgPorVial')}</label><label>Cantidad de viales${numInput('n', '1', 'inputmode="numeric"')}</label></div>
        <div class="grid2"><label>Lote<input name="lote" autocomplete="off"></label><label>Vencimiento<input name="vencimiento" type="date"></label></div>
        <label>Ubicación<select name="ubicacion">${Object.entries(UBIC).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <button class="btn" data-a="vial-agregar">Ingresar</button>
      </form></details>
    ${grupos || '<p class="muted">Sin viales todavía.</p>'}`;
}

function cardVial(S, v, hoy, umbral) {
  const st = estadoVial(v, hoy, umbral);
  const s = v.stock?.ok ? v.stock.value : null;
  let cuerpo = `<div class="meta mono">${fmtMg(v.mgPorVial)} mg${v.lote ? ` · lote ${esc(v.lote)}` : ''}${v.vencimiento ? ` · vence ${fechaCorta(v.vencimiento)}` : ''}</div>`;
  if (v.estado !== 'sellado') {
    cuerpo += `<div class="mono kv">
      <span>${v.solventes.map((x) => `${fmtMl(x.mL)} mL ${esc(x.tipo)}`).join(' + ')}</span>
      <span>${fmtMg(v.mgPorVial)} mg ÷ ${fmtMl(v.volumenTotalMl)} mL = <b>${fmtMg(v.concentracionMgMl)} mg/mL</b></span>
      ${v.mlPorPuff ? `<span>${fmtMl3(v.mlPorPuff)} mL/puff = ${fmtMcg(v.concentracionMgMl * v.mlPorPuff * 1000)} mcg/puff</span>` : ''}
      <span>Reconst. ${fechaCorta(v.fechaReconst)} · descarte ${fechaCorta(v.fechaDescarte)}</span>
      ${s ? `<span>Quedan ${fmtMl(s.mL)} mL = ${fmtMg(s.mg)} mg${s.administracionesAprox != null ? ` · ~${s.administracionesAprox} adm.` : ''} · ${v.dosisValidas} dosis</span>` : ''}
    </div>${s ? `<div class="bar"><i class="${st.tono}" style="width:${s.fraccion * 100}%"></i></div>` : ''}`;
  }
  if (v.correcciones.length) cuerpo += `<div class="hint">${v.correcciones.length} corrección(es) · última: ${esc(v.correcciones.at(-1).motivo)}</div>`;
  const acts = v.estado === 'sellado'
    ? `<button class="btn sm" data-a="vial-reconst-form" data-vid="${v.vialId}">Reconstituir</button>`
    : v.estado === 'en_uso' ? `<button class="btn sm ghost" data-a="vial-etiqueta" data-vid="${v.vialId}">Etiqueta</button>` : '';
  const extra = v.estado !== 'descartado'
    ? `<button class="btn sm ghost" data-a="vial-corregir-form" data-vid="${v.vialId}">Corregir</button>
       <button class="btn sm ghost danger" data-a="vial-descartar-form" data-vid="${v.vialId}">Descartar</button>` : '';
  return `<div class="card vial" data-vid="${v.vialId}"><div class="row">${badge(st.txt, st.tono)}${v.estado === 'en_uso' ? chipEdadVial(v, hoy) : ''}<span class="sp"></span><span class="mono muted">#${v.vialId.slice(0, 4)}</span></div>${cuerpo}<div class="acts">${acts}${extra}</div></div>`;
}

function filaSolvente(i, tipo = 'bac', mL = '') {
  return `<div class="grid2 solv"><select name="sol_tipo">${Object.entries(SOLVENTES).map(([k, v]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${v}</option>`).join('')}</select>${numInput('sol_ml', mL, 'placeholder="mL"')}</div>`;
}

function leerReconst(form) {
  const o = formObj(form);
  const tipos = [].concat(o.sol_tipo || []), mls = [].concat(o.sol_ml || []);
  return {
    solventes: tipos.map((t, i) => ({ tipo: t, mL: mls[i] })).filter((s) => String(s.mL).trim() !== ''),
    fecha: o.fecha, validezDias: o.validezDias, mlPorPuff: o.mlPorPuff ?? '', notas: o.notas || '',
  };
}

function previewReconst(S, v, d) {
  const tot = sumarSolventes(d.solventes.map((s) => ({ ...s, mL: aNumero(s.mL) })));
  if (!tot.ok) return `<span class="err">${esc(tot.error)}</span>`;
  const c = concentracion(v.mgPorVial, tot.value);
  if (!c.ok) return `<span class="err">${esc(c.error)}</span>`;
  const dias = aNumero(d.validezDias);
  let out = `${fmtMg(v.mgPorVial)} mg ÷ ${fmtMl(tot.value)} mL = <b>${fmtMg(c.value)} mg/mL</b> = ${fmtMcg(c.value * 1000)} mcg/mL = ${fmtMcg(c.value * 10)} mcg/UI`;
  if (d.mlPorPuff !== '' && d.mlPorPuff != null) {
    const p = mcgPorPuff(c.value, d.mlPorPuff);
    out += p.ok ? `<br>${fmtMl3(aNumero(d.mlPorPuff))} mL/puff → <b>${fmtMcg(p.value)} mcg/puff</b>` : `<br><span class="err">${esc(p.error)}</span>`;
  }
  out += dias > 0 && d.fecha ? `<br>Descarte: ${fechaCorta(sumarDias(d.fecha, dias))}` : '<br><span class="err">validez inválida</span>';
  return out;
}

export const acciones = {
  async 'vial-agregar'(el, ctx) {
    const o = formObj(el.closest('form'));
    const n = Math.trunc(aNumero(o.n));
    if (!(n >= 1 && n <= 50)) throw new Error('cantidad de viales: entre 1 y 50');
    const evs = Array.from({ length: n }, () => agregarVial({ compoundId: o.compoundId, mgPorVial: o.mgPorVial, lote: o.lote, vencimiento: o.vencimiento, ubicacion: o.ubicacion }));
    await ctx.emit(...evs);
    ctx.toast(`${n} vial${n > 1 ? 'es' : ''} ingresado${n > 1 ? 's' : ''}`);
  },
  'vial-reconst-form'(el, ctx) {
    const v = ctx.S.viales[el.dataset.vid];
    const c = ctx.S.compuestos[v.compoundId];
    const val = ajuste(ctx.S, 'validezPostReconstitucionDias');
    const box = ctx.modal(`<h2>RECONSTITUIR</h2><p>${dot(c.color)} <b>${esc(c.nombre)}</b> · ${fmtMg(v.mgPorVial)} mg</p>
      <form class="form" data-vid="${v.vialId}">
        <fieldset><legend>Solventes (en orden de agregado)</legend><div id="solventes">${filaSolvente(0)}</div>
        <button class="btn sm ghost" data-a="vial-solv-add">+ otro solvente</button></fieldset>
        <div class="grid2"><label>Fecha<input name="fecha" type="date" value="${ctx.hoy}"></label>
        <label>Validez (días)${numInput('validezDias', val.value)}<span class="hint">${val.src === 'usuario' ? 'tu ajuste' : `default genérico (${esc(val.src)}), editable`}</span></label></div>
        ${c.via === 'nasal' ? `<label>mL por puff del spray${numInput('mlPorPuff', '', 'placeholder="p. ej. 0,1"')}</label>` : ''}
        <label>Notas<input name="notas" autocomplete="off"></label>
        <div class="cuenta mono" id="prev-reconst">—</div>
        <button class="btn" data-a="vial-reconst">Confirmar reconstitución</button>
      </form>`, { onInput: () => actualizarPrev(ctx, v) });
    box.querySelector('input[name=sol_ml]')?.focus();
  },
  'vial-nuevo'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    if (!c) throw new Error('compuesto inexistente');
    ctx.modal(formNuevoVial(ctx.S, c, ctx.hoy), { onInput: () => previewNuevoVial(ctx.S, c) });
    previewNuevoVial(ctx.S, c);
  },
  async 'vial-nuevo-ok'(el, ctx) {
    const form = el.closest('form');
    const c = ctx.S.compuestos[form.dataset.cid];
    const { o, reconst, descartar } = leerNuevoVial(form);
    const nuevo = o.vialId === '__nuevo';
    const sellado = nuevo ? null : ctx.S.viales[o.vialId];
    if (!nuevo && sellado?.estado !== 'sellado') throw new Error('ese vial ya no está sellado');
    const evs = nuevoVial(
      { compoundId: c.compoundId, vialSellado: sellado, mgPorVial: o.mgPorVial },
      reconst,
      descartar.map((vialId) => ({ vialId, motivo: o.motivo || 'otro', notas: o.notas || '' })),
    );
    await ctx.emit(...evs);
    const vialId = evs.find((e) => e.type === 'VIAL_RECONSTITUTE').payload.vialId;
    const txt = etiqueta(ctx.S, ctx.S.viales[vialId]);
    ctx.modal(`<h2>ETIQUETA DEL VIAL</h2><p>Escribila en el vial ahora. Si un vial no se puede identificar con certeza, la única opción es descartarlo.</p>
      <div class="cuenta mono big-label">${esc(txt)}</div>
      <div class="acts"><button class="btn" data-a="copiar" data-txt="${esc(txt)}">Copiar</button><button class="btn ghost" data-a="cerrar-modal">Listo</button></div>`);
  },
  'vial-solv-add'(el) {
    document.getElementById('solventes').insertAdjacentHTML('beforeend', filaSolvente(1));
  },
  async 'vial-reconst'(el, ctx) {
    const form = el.closest('form');
    const v = ctx.S.viales[form.dataset.vid];
    const ev = reconstituirVial(v, leerReconst(form));
    await ctx.emit(ev);
    const nv = ctx.S.viales[v.vialId];
    const txt = etiqueta(ctx.S, nv);
    ctx.modal(`<h2>ETIQUETA DEL VIAL</h2><p>Escribila en el vial ahora. Si un vial no se puede identificar con certeza, la única opción es descartarlo.</p>
      <div class="cuenta mono big-label">${esc(txt)}</div>
      <div class="acts"><button class="btn" data-a="copiar" data-txt="${esc(txt)}">Copiar</button><button class="btn ghost" data-a="cerrar-modal">Listo</button></div>`);
  },
  async 'vial-etiqueta'(el, ctx) {
    const v = ctx.S.viales[el.dataset.vid];
    const txt = etiqueta(ctx.S, v);
    ctx.modal(`<h2>ETIQUETA</h2><div class="cuenta mono big-label">${esc(txt)}</div>
      <div class="acts"><button class="btn" data-a="copiar" data-txt="${esc(txt)}">Copiar</button><button class="btn ghost" data-a="cerrar-modal">Cerrar</button></div>`);
  },
  async copiar(el, ctx) {
    ctx.toast((await copiar(el.dataset.txt)) ? 'Copiado' : 'No se pudo copiar: seleccioná el texto', 'ok');
  },
  'vial-corregir-form'(el, ctx) {
    const v = ctx.S.viales[el.dataset.vid];
    const rec = v.estado !== 'sellado';
    ctx.modal(`<h2>CORREGIR VIAL</h2><p class="hint">Corrige hacia adelante: las dosis ya registradas conservan sus cifras. Dejá vacío lo que no cambia.</p>
      <form class="form" data-vid="${v.vialId}">
        <div class="grid2"><label>mg por vial${numInput('mgPorVial', '', `placeholder="${fmtMg(v.mgPorVial)}"`)}</label>
        ${rec ? `<label>Volumen total (mL)${numInput('volumenTotalMl', '', `placeholder="${fmtMl(v.volumenTotalMl)}"`)}</label>` : ''}</div>
        ${rec ? `<div class="grid2"><label>Validez (días)${numInput('validezDias', '', `placeholder="${v.validezDias ?? ''}"`)}</label>
        ${v.mlPorPuff != null || ctx.S.compuestos[v.compoundId]?.via === 'nasal' ? `<label>mL por puff${numInput('mlPorPuff', '', `placeholder="${v.mlPorPuff ?? ''}"`)}</label>` : ''}</div>` : ''}
        <div class="grid2"><label>Lote<input name="lote" placeholder="${esc(v.lote)}" autocomplete="off"></label><label>Vencimiento<input name="vencimiento" type="date"></label></div>
        <label>Ubicación<select name="ubicacion"><option value="">(sin cambio)</option>${Object.entries(UBIC).map(([k, x]) => `<option value="${k}">${x}</option>`).join('')}</select></label>
        <label>Motivo (obligatorio)<input name="motivo" required autocomplete="off"></label>
        <button class="btn" data-a="vial-corregir">Registrar corrección</button>
      </form>`);
  },
  async 'vial-corregir'(el, ctx) {
    const form = el.closest('form');
    const v = ctx.S.viales[form.dataset.vid];
    const o = formObj(form);
    const campos = {};
    for (const k of ['mgPorVial', 'volumenTotalMl', 'validezDias', 'mlPorPuff', 'lote', 'vencimiento', 'ubicacion']) {
      if (o[k] != null && String(o[k]).trim() !== '') campos[k] = o[k];
    }
    if (!Object.keys(campos).length) throw new Error('no cambiaste ningún campo');
    if (!o.motivo?.trim()) throw new Error('el motivo es obligatorio');
    for (const k of ['mgPorVial', 'volumenTotalMl', 'validezDias', 'mlPorPuff']) if (k in campos && !(aNumero(campos[k]) > 0)) throw new Error(`${k}: tiene que ser mayor que 0`);
    const target = v.eventIds.at(-1);
    await ctx.emit(corregirVial(v, target, campos, o.motivo.trim()));
    ctx.cerrarModal();
    ctx.toast('Corrección registrada');
  },
  'vial-descartar-form'(el, ctx) {
    const v = ctx.S.viales[el.dataset.vid];
    ctx.modal(`<h2>DESCARTAR VIAL</h2><form class="form" data-vid="${v.vialId}">
      <label>Motivo<select name="motivo">${Object.entries(MOTIVOS_DESCARTE).map(([k, x]) => `<option value="${k}">${x}</option>`).join('')}</select></label>
      <label>Notas<input name="notas" autocomplete="off"></label>
      <button class="btn danger" data-a="vial-descartar">Descartar</button></form>`);
  },
  async 'vial-descartar'(el, ctx) {
    const form = el.closest('form');
    const o = formObj(form);
    await ctx.emit(descartarVial(form.dataset.vid, o.motivo, o.notas || ''));
    ctx.cerrarModal();
    ctx.toast('Vial descartado');
  },
};

// Datos de partida del modal "nuevo vial": copia la receta del último vial reconstituido del compuesto.
function recetaPrevia(S, compoundId) {
  const prev = Object.values(S.viales)
    .filter((v) => v.compoundId === compoundId && v.solventes)
    .sort((a, b) => (b.fechaReconst || '').localeCompare(a.fechaReconst || ''))[0];
  return prev || null;
}

function formNuevoVial(S, c, hoy) {
  const sellados = Object.values(S.viales).filter((v) => v.compoundId === c.compoundId && v.estado === 'sellado');
  const abiertos = vialesEnUso(S, c.compoundId);
  const prev = recetaPrevia(S, c.compoundId);
  const val = ajuste(S, 'validezPostReconstitucionDias');
  const sols = prev?.solventes?.length ? prev.solventes : [{ tipo: 'bac', mL: '' }];
  return `<h2>NUEVO VIAL · ${esc(c.nombre)}</h2>
    <p class="hint">Reconstituye un vial nuevo dentro del mismo protocolo: la rutina y el ciclo siguen igual.</p>
    <form class="form" data-cid="${c.compoundId}">
      <label>Vial a abrir<select name="vialId">${sellados.map((v) => `<option value="${v.vialId}">#${esc(v.vialId.slice(0, 4))} · ${fmtMg(v.mgPorVial)} mg · ${UBIC[v.ubicacion] || v.ubicacion}</option>`).join('')}<option value="__nuevo" ${sellados.length ? '' : 'selected'}>Uno que no tengo cargado (ingresar)</option></select></label>
      <label id="nv-mg" ${sellados.length ? 'hidden' : ''}>mg del vial nuevo${numInput('mgPorVial', prev?.mgPorVial ?? '')}</label>
      <fieldset><legend>Solventes (en orden de agregado)${prev ? ' · copiados del vial anterior' : ''}</legend><div id="solventes">${sols.map((s, i) => filaSolvente(i, s.tipo, s.mL)).join('')}</div>
        <button class="btn sm ghost" data-a="vial-solv-add">+ otro solvente</button></fieldset>
      <div class="grid2"><label>Fecha<input name="fecha" type="date" value="${hoy}"></label>
        <label>Validez (días)${numInput('validezDias', prev?.validezDias ?? val.value)}</label></div>
      ${c.via === 'nasal' ? `<label>mL por puff del spray${numInput('mlPorPuff', prev?.mlPorPuff ?? '')}</label>` : ''}
      ${abiertos.length ? `<fieldset><legend>${abiertos.length > 1 ? 'Viales abiertos' : 'Vial abierto'}</legend>
        ${abiertos.map((v) => `<label class="inline"><input type="checkbox" name="descartar" value="${v.vialId}" checked> Descartar #${esc(v.vialId.slice(0, 4))} · ${chipEdadVial(v, hoy)}</label>`).join('')}
        <label>Motivo<select name="motivo">${Object.entries(MOTIVOS_DESCARTE).map(([k, x]) => `<option value="${k}" ${k === 'otro' ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Nota<input name="notas" value="Pérdida de efecto" autocomplete="off"></label>
        <p class="hint">Si lo dejás abierto, la rutina sigue calculando con el vial más viejo: sus mL y mcg pueden no coincidir con el nuevo.</p></fieldset>` : ''}
      <div class="cuenta mono" id="prev-reconst">—</div>
      <button class="btn" data-a="vial-nuevo-ok">Confirmar nuevo vial</button>
    </form>`;
}

function leerNuevoVial(form) {
  const o = formObj(form);
  return { o, reconst: leerReconst(form), descartar: [].concat(o.descartar || []) };
}

function previewNuevoVial(S, c) {
  const form = document.querySelector('#modal form');
  const out = document.getElementById('prev-reconst');
  if (!form || !out) return;
  const { o, reconst } = leerNuevoVial(form);
  document.getElementById('nv-mg').hidden = o.vialId !== '__nuevo';
  const v = o.vialId === '__nuevo' ? { mgPorVial: aNumero(o.mgPorVial) } : S.viales[o.vialId];
  out.innerHTML = v?.mgPorVial > 0 ? previewReconst(S, v, reconst) : '<span class="err">falta los mg del vial</span>';
}

function actualizarPrev(ctx, v) {
  const form = document.querySelector('#modal form');
  const out = document.getElementById('prev-reconst');
  if (form && out) out.innerHTML = previewReconst(ctx.S, v, leerReconst(form));
}
