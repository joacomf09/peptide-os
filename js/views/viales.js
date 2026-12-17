// views/viales.js — inventario: sellados / en uso / descartados; reconstitución, corrección, descarte.
import { SOLVENTES, MOTIVOS_DESCARTE } from '../engine.js';
import { agregarVial, reconstituirVial, corregirVial, descartarVial, nuevoVial, sumarDias } from '../events.js';
import { ajuste } from '../reducer.js';
import { concentracion, sumarSolventes, mcgPorPuff, fmtMg, fmtMl, fmtMl3, fmtMcg, aNumero } from '../calc.js';
import { diasEntre } from '../plan.js';
import { esc, dot, badge, fechaCorta, numInput, formObj, copiar, item, barra, fechaDM } from '../ui.js';
import { chipEdadVial } from './comun.js';
import { vialesEnUso } from '../plan.js';

const UBIC = { heladera: 'Heladera', freezer: 'Congelador', ambiente: 'Ambiente' };

// Código de unidad derivado (no se guarda: no cambia el esquema). Prefijo por compuesto, único entre
// compuestos; número por orden de ingreso dentro del compuesto. Ej.: "EP-01".
export function codigos(S) {
  const comps = Object.values(S.compuestos).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const limpio = (n) => n.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'XX';
  const pref = {};
  const usados = new Set();
  for (const c of comps) {
    const base = limpio(c.nombre);
    let len = 2, p = base.slice(0, len);
    while (usados.has(p) && len < base.length) p = base.slice(0, ++len);
    let k = 2; const p0 = p; while (usados.has(p)) p = `${p0}${k++}`;
    usados.add(p); pref[c.compoundId] = p;
  }
  const out = {};
  for (const c of comps) {
    Object.values(S.viales).filter((v) => v.compoundId === c.compoundId)
      .sort((x, y) => (x.ingreso || '').localeCompare(y.ingreso || '') || x.vialId.localeCompare(y.vialId))
      .forEach((v, i) => { out[v.vialId] = `${pref[c.compoundId]}-${String(i + 1).padStart(2, '0')}`; });
  }
  return out;
}

function estadoVial(v, hoy, umbral) {
  if (v.estado === 'descartado') return { txt: `Descartado${MOTIVOS_DESCARTE[v.descarte?.motivo] ? ` · ${MOTIVOS_DESCARTE[v.descarte.motivo].toLowerCase()}` : ''}`, crit: false, dim: true };
  if (v.estado === 'sellado') {
    if (v.vencimiento && v.vencimiento <= hoy) return { txt: 'Sellado · vencido', crit: true };
    return { txt: 'Sellado', dim: true };
  }
  if (v.stock?.ok && v.stock.value.sobregiro) return { txt: 'Sobregiro', crit: true };
  if (v.fechaDescarte && v.fechaDescarte <= hoy) return { txt: 'Descarte vencido', crit: true };
  if (v.fechaDescarte && diasEntre(hoy, v.fechaDescarte) <= umbral) return { txt: `Descarte en ${diasEntre(hoy, v.fechaDescarte)} días` };
  return { txt: 'En uso' };
}

export function etiqueta(S, v, cod) {
  const c = S.compuestos[v.compoundId];
  return `${cod ? `${cod} · ` : ''}${c?.nombre ?? '?'} · ${fmtMg(v.concentracionMgMl)} mg/mL · Rec ${fechaCorta(v.fechaReconst)} · Desc ${fechaCorta(v.fechaDescarte)}`;
}

function formIngreso(comps, abierto, cidSel) {
  return `<details class="form-wrap" ${abierto ? 'open' : ''}><summary>Ingresar viales</summary>
    <form class="form">
      <label>Compuesto<select name="compoundId">${comps.map((c) => `<option value="${esc(c.compoundId)}" ${c.compoundId === cidSel ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
      <div class="grid2"><label>mg por vial${numInput('mgPorVial')}</label><label>Cantidad de viales${numInput('n', '1', 'inputmode="numeric"')}</label></div>
      <div class="grid2"><label>Lote<input name="lote" autocomplete="off"></label><label>Vencimiento<input name="vencimiento" type="date"></label></div>
      <label>Ubicación<select name="ubicacion">${Object.entries(UBIC).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <button class="btn block" data-a="vial-agregar">Guardar ingreso</button>
    </form></details>`;
}

export function render(ctx) {
  const { S, hoy } = ctx;
  const [cid, vid] = ctx.ruta.params;
  const umbral = ajuste(S, 'alertaVencimientoDias').value;
  const comps = Object.values(S.compuestos).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const abrir = ctx._abrirIngreso; ctx._abrirIngreso = false;
  if (!comps.length) return '<h1>Viales</h1><p>Primero cargá un compuesto.</p><a class="btn block" href="#compuestos">Ir a compuestos</a>';
  const cod = codigos(S);
  if (cid && S.compuestos[cid]) return detalleCompuesto(ctx, cid, vid, cod, umbral);

  // Una fila por grupo: compuesto + mg por vial + estado + ubicación.
  const filas = comps.map((c) => {
    const vs = Object.values(S.viales).filter((v) => v.compoundId === c.compoundId && v.estado !== 'descartado');
    if (!vs.length) return '';
    const grupos = {};
    for (const v of vs) {
      const k = `${v.estado}|${v.mgPorVial}|${v.estado === 'sellado' ? v.ubicacion : ''}`;
      (grupos[k] ||= []).push(v);
    }
    return Object.values(grupos).sort((a, b) => (a[0].estado === 'en_uso' ? -1 : 1) - (b[0].estado === 'en_uso' ? -1 : 1)).map((g) => {
      const v0 = g[0];
      const st = estadoVial(v0, hoy, umbral);
      const crit = g.some((v) => estadoVial(v, hoy, umbral).crit);
      const enUso = v0.estado === 'en_uso';
      const l2 = enUso
        ? g.map((v) => `${cod[v.vialId]} · descarte ${fechaDM(v.fechaDescarte)}${v.stock?.ok ? ` · quedan ${fmtMg(v.stock.value.mg)} mg` : ''}`).join(' · ')
        : `${g.map((v) => cod[v.vialId]).join(', ')} · ${UBIC[v0.ubicacion] || v0.ubicacion}${v0.vencimiento ? ` · vence ${fechaDM(v0.vencimiento, true)}` : ''}`;
      return item({ t: `${esc(c.nombre)} · ${fmtMg(v0.mgPorVial)} mg`, r: `${g.length} ${enUso ? 'en uso' : g.length > 1 ? 'sellados' : 'sellado'}`, rCls: crit ? 'crit' : enUso ? '' : 'dim',
        l2: `${crit ? `<span class="crit">${esc(g.map((v) => estadoVial(v, hoy, umbral)).find((x) => x.crit).txt)}</span> · ` : ''}${esc(l2)}`, href: `#viales/${encodeURIComponent(c.compoundId)}`, aria: `${c.nombre}, ${g.length} ${st.txt}` });
    }).join('');
  }).join('');
  const nDesc = Object.values(S.viales).filter((v) => v.estado === 'descartado').length;
  return `<h1>Viales</h1>
    <p class="sub-acc">${Object.values(S.viales).filter((v) => v.estado === 'en_uso').length} en uso · ${Object.values(S.viales).filter((v) => v.estado === 'sellado').length} sellados</p>
    <div class="list">${filas || item({ t: 'Sin viales todavía' })}</div>
    ${nDesc ? `<p class="hint">${nDesc} viales descartados: se ven dentro de cada compuesto.</p>` : ''}
    ${formIngreso(comps, abrir || !filas)}`;
}

function detalleCompuesto(ctx, cid, vid, cod, umbral) {
  const { S, hoy } = ctx;
  const c = S.compuestos[cid];
  const orden = { en_uso: 0, sellado: 1, descartado: 2 };
  const vs = Object.values(S.viales).filter((v) => v.compoundId === cid)
    .sort((a, b) => orden[a.estado] - orden[b.estado] || cod[a.vialId].localeCompare(cod[b.vialId]));
  const sel = vid && S.viales[vid]?.compoundId === cid ? vid : null;
  const fila = (v) => {
    const st = estadoVial(v, hoy, umbral);
    const s = v.stock?.ok ? v.stock.value : null;
    const l2 = v.estado === 'sellado'
      ? `${fmtMg(v.mgPorVial)} mg · ${UBIC[v.ubicacion] || v.ubicacion}${v.lote ? ` · lote ${esc(v.lote)}` : ''}${v.vencimiento ? ` · vence ${fechaDM(v.vencimiento, true)}` : ''}`
      : v.estado === 'en_uso' ? `${fmtMg(v.concentracionMgMl)} mg/mL · reconstituido ${fechaDM(v.fechaReconst)} · descarte ${fechaDM(v.fechaDescarte)}${s ? ` · quedan ${fmtMl(s.mL)} mL (${fmtMg(s.mg)} mg)` : ''}`
      : `Descartado ${v.descarte?.fecha ? fechaDM(v.descarte.fecha.slice(0, 10), true) : ''}`;
    const abierto = v.vialId === sel;
    const acciones = abierto && v.estado !== 'descartado' ? `<div class="acts">
        ${v.estado === 'sellado' ? `<button class="btn sm" data-a="vial-reconst-form" data-vid="${esc(v.vialId)}">Reconstituir</button>` : `<button class="btn sm ghost" data-a="vial-etiqueta" data-vid="${esc(v.vialId)}">Etiqueta</button>`}
        <button class="btn sm ghost" data-a="vial-corregir-form" data-vid="${esc(v.vialId)}">Corregir</button>
        <button class="btn sm ghost danger" data-a="vial-descartar-form" data-vid="${esc(v.vialId)}">Descartar</button></div>
        ${v.correcciones.length ? `<p class="hint">${v.correcciones.length} corrección(es) · última: ${esc(v.correcciones.at(-1).motivo)}</p>` : ''}` : '';
    return `<div class="item-wrap ${abierto ? 'abierto' : ''}" id="vial-${esc(v.vialId)}">${item({ t: `<b>${cod[v.vialId]}</b>`, r: esc(st.txt), rCls: st.crit ? 'crit' : st.dim ? 'dim' : '', l2,
      a: 'vial-sel', data: { cid, vid: v.vialId }, aria: `${cod[v.vialId]}, ${st.txt}${abierto ? ', seleccionado' : ''}`, extra: s && v.estado === 'en_uso' ? barra(s.fraccion) : '' })}${acciones}</div>`;
  };
  const activos = vs.filter((v) => v.estado !== 'descartado');
  const desc = vs.filter((v) => v.estado === 'descartado');
  return `<a class="lnk" href="#viales">‹ Viales</a>
    <h1>${esc(c.nombre)}</h1>
    <p class="sub-acc">${activos.length} unidades · elegí una para ver sus acciones</p>
    <div class="list">${activos.map(fila).join('') || item({ t: 'Sin viales activos' })}</div>
    ${desc.length ? `<details class="form-wrap"><summary>${desc.length} descartados</summary><div class="list">${desc.map(fila).join('')}</div></details>` : ''}
    ${formIngreso(Object.values(S.compuestos).sort((a, b) => a.nombre.localeCompare(b.nombre)), false, cid)}
    <a class="lnk chev" href="#compuestos/${encodeURIComponent(cid)}">Ver ficha del compuesto</a>`;
}

export function montar(main, ctx) {
  const vid = ctx.ruta.params[1];
  if (vid) main.querySelector(`#vial-${CSS.escape(vid)}`)?.scrollIntoView({ block: 'center' });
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
  'vial-sel'(el, ctx) {
    const { cid, vid } = el.dataset;
    ctx.nav(ctx.ruta.params[1] === vid ? `#viales/${encodeURIComponent(cid)}` : `#viales/${encodeURIComponent(cid)}/${encodeURIComponent(vid)}`, { replace: true });
  },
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
    const txt = etiqueta(ctx.S, v, codigos(ctx.S)[v.vialId]);
    ctx.modal(`<h2>Etiqueta</h2><div class="cuenta mono big-label">${esc(txt)}</div>
      <div class="acts"><button class="btn" data-a="copiar" data-txt="${esc(txt)}">Copiar</button><button class="btn ghost" data-a="cerrar-modal">Cerrar</button></div>`);
  },
  async copiar(el, ctx) {
    ctx.toast((await copiar(el.dataset.txt)) ? 'Copiado' : 'No se pudo copiar: seleccioná el texto', 'ok');
  },
  'vial-corregir-form'(el, ctx) {
    const v = ctx.S.viales[el.dataset.vid];
    const rec = v.estado !== 'sellado';
    ctx.modal(`<h2>Corregir ${codigos(ctx.S)[v.vialId]} · ${esc(ctx.S.compuestos[v.compoundId]?.nombre || '')}</h2><p class="hint">Corrige hacia adelante: las dosis ya registradas conservan sus cifras. Dejá vacío lo que no cambia.</p>
      <form class="form" data-vid="${v.vialId}">
        <div class="grid2"><label>mg por vial${numInput('mgPorVial', '', `placeholder="${fmtMg(v.mgPorVial)}"`)}</label>
        ${rec ? `<label>Volumen total (mL)${numInput('volumenTotalMl', '', `placeholder="${fmtMl(v.volumenTotalMl)}"`)}</label>` : ''}</div>
        ${rec ? `<div class="grid2"><label>Validez (días)${numInput('validezDias', '', `placeholder="${v.validezDias ?? ''}"`)}</label>
        ${v.mlPorPuff != null || ctx.S.compuestos[v.compoundId]?.via === 'nasal' ? `<label>mL por puff${numInput('mlPorPuff', '', `placeholder="${v.mlPorPuff ?? ''}"`)}</label>` : ''}</div>` : ''}
        <div class="grid2"><label>Lote<input name="lote" placeholder="${esc(v.lote)}" autocomplete="off"></label><label>Vencimiento<input name="vencimiento" type="date"></label></div>
        <label>Ubicación<select name="ubicacion"><option value="">(sin cambio)</option>${Object.entries(UBIC).map(([k, x]) => `<option value="${k}">${x}</option>`).join('')}</select></label>
        <label>Motivo (obligatorio)<input name="motivo" required autocomplete="off"></label>
        <button class="btn block" data-a="vial-corregir">Guardar corrección de ${codigos(ctx.S)[v.vialId]}</button>
        <button type="button" class="btn ghost block" data-a="cerrar-modal">Cancelar</button>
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
    const cod = codigos(ctx.S)[v.vialId];
    const nom = ctx.S.compuestos[v.compoundId]?.nombre || '';
    ctx.modal(`<h2>¿Descartar ${cod} · ${esc(nom)}?</h2><p class="hint">El vial sale del inventario. Queda en el historial; no se borra.</p><form class="form" data-vid="${v.vialId}">
      <label>Motivo<select name="motivo">${Object.entries(MOTIVOS_DESCARTE).map(([k, x]) => `<option value="${k}">${x}</option>`).join('')}</select></label>
      <label>Notas<input name="notas" autocomplete="off"></label>
      <button class="btn danger block" data-a="vial-descartar">Descartar ${cod} · ${esc(nom)}</button>
      <button type="button" class="btn ghost block" data-a="cerrar-modal">Cancelar</button></form>`);
  },
  async 'vial-descartar'(el, ctx) {
    const form = el.closest('form');
    const o = formObj(form);
    await ctx.emit(descartarVial(form.dataset.vid, o.motivo, o.notas || ''));
    ctx.cerrarModal();
    ctx.toast(`${codigos(ctx.S)[form.dataset.vid] || 'Vial'} descartado`);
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
