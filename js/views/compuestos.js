// views/compuestos.js — biblioteca personal + ficha (overview) de cada compuesto + ciclos.
import { VIAS, UNIDADES, ESTADOS_COMPUESTO, DIAS_CORTOS, sitiosDeVia } from '../engine.js';
import { definirCompuesto, actualizarCompuesto, normalizarFicha, iniciarCiclo, cerrarCiclo, sumarDias, definirProtocolo, cerrarProtocolo, finalizarCiclo, cambiarEstado } from '../events.js';
import { protocoloVigente, protocolosDe, proyeccionStock, usosSemana, incompatibles, alertasTodas, semanaEnCurso, tramoPara } from '../agenda.js';
import { estadoBadge, alertasCompuestoHtml, cantidadTxt, vialDeReferencia, vialesLineaHtml } from './comun.js';
import { descanso, estadoCiclo, alertas, resumenAnual, ultimaReconstitucion, fechasCiclo, ciclosDe, icsCiclo, diasEntre } from '../plan.js';
import { fmtMg, fmtMl, fmtMcg } from '../calc.js';
import { esc, dot, badge, viaLabel, fechaCorta, numInput, formObj, compartirArchivo, item, barra, fechaDM } from '../ui.js';
import { avisosDe } from '../avisos.js';

const PALETA = ['#4d9fff', '#00ffa3', '#ff4d6d', '#ffd166', '#a0ff70', '#ff8c42', '#bf7fff', '#7cb8ff', '#ff6bd6', '#40e0d0', '#c0c0ff', '#ffb3a7'];

export function faseInfo(e) {
  switch (e.fase) {
    case 'on': return e.sinPlan
      ? { txt: `ON · día ${e.dia}`, tono: 'green' }
      : { txt: `ON · día ${e.dia}/${e.maxDias}`, tono: e.enVentana ? 'yellow' : 'green' };
    case 'pausa': return { txt: `PAUSA · día ${e.diaPausa}/${e.pausaDias}`, tono: 'blue' };
    case 'pausa_terminada': return { txt: 'PAUSA TERMINADA', tono: 'yellow' };
    case 'futuro': return { txt: `EMPIEZA EN ${e.empiezaEn} D`, tono: 'muted' };
    case 'cerrado': return { txt: 'CICLO CERRADO', tono: 'muted' };
    default: return { txt: 'SIN CICLO', tono: 'muted' };
  }
}

const planTxt = (p) => p ? `ON ${p.onDias}${p.onDiasMax && p.onDiasMax !== p.onDias ? `–${p.onDiasMax}` : ''} días → pausa ${p.pausaDias} días${p.repetir === false ? ' · sin repetición' : ''}` : 'sin plan cargado';

export function avisosHtml(lista) {
  if (!lista.length) return '';
  return `<section class="avisos">${lista.map((a) => `
    <div class="aviso ${a.nivel}">
      <span>${esc(a.texto)}</span>
      ${a.accion === 'empezar' ? `<button class="btn sm" data-a="ciclo-preview" data-cid="${a.compoundId}">Empezar</button>` : ''}
      ${(a.acciones || []).map((x) => `<button class="btn sm ${x.a === 'aviso-visto' ? 'ghost' : ''}" data-a="${x.a}" data-cid="${a.compoundId}" data-key="${esc(a.key || '')}">${esc(x.label)}</button>`).join('')}
      ${a.compoundId && !a.accion && !a.acciones ? `<a class="lnk" href="#compuestos/${a.compoundId}">ver</a>` : ''}
    </div>`).join('')}</section>`;
}

const FILTROS = { todos: 'Todos', activo: 'Activos', pendiente: 'Pendientes', detenido: 'Detenidos', freezer: 'Congelador', archivado: 'Archivo' };
const ESTADO_TXT = { activo: 'Activo', pendiente: 'Pendiente', detenido: 'Detenido', freezer: 'Congelador', archivado: 'Archivado' };

export function protoTxt(S, c, hoy) {
  const pr = protocoloVigente(S, c.compoundId, hoy);
  if (!pr) return 'sin protocolo';
  if (pr.modo === 'demanda') return `a demanda${pr.maxPorSemana ? ` (máx ${pr.maxPorSemana}/sem)` : ''}`;
  const dias = pr.diasSemana.length === 7 ? 'diario' : pr.diasSemana.map((d) => DIAS_CORTOS[d]).join('/');
  return `${dias} ${pr.horario}`;
}

// Modalidad, fase y estado administrativo por separado (ficha p. 9).
export function modalidad(S, c, hoy) {
  const pr = protocoloVigente(S, c.compoundId, hoy);
  if (!pr) return { clave: 'sin', label: 'Sin protocolo', l2: 'Sin protocolo vigente' };
  if (pr.modo === 'demanda') return { clave: 'demanda', label: 'A demanda', l2: `${usosSemana(S, c.compoundId, hoy)} registros esta semana${pr.maxPorSemana ? ` · máx ${pr.maxPorSemana}` : ''}` };
  const dias = pr.diasSemana.length === 7 ? 'Todos los días' : pr.diasSemana.map((d) => DIAS_CORTOS[d].toLowerCase()).join(' · ');
  return { clave: 'fija', label: 'Agenda fija', l2: `${dias} · ${pr.horario}` };
}

export function faseFila(e) {
  switch (e.fase) {
    case 'on': return e.sinPlan ? { label: 'En curso', l2: `Día ${e.dia}`, pct: null } : { label: 'En curso', l2: `Día ${e.dia} de ${e.maxDias}`, pct: e.dia / e.maxDias };
    case 'pausa': return { label: 'En descanso', l2: `Día ${e.diaPausa} de ${e.pausaDias} · hasta el ${fechaDM(sumarDias(e.finPausa, -1))}`, pct: e.diaPausa / e.pausaDias };
    case 'pausa_terminada': return { label: 'Descanso completo', l2: 'Ya podés empezar un ciclo nuevo', pct: 1 };
    case 'futuro': return { label: 'Próximo', l2: `Empieza el ${fechaDM(e.inicio)}`, pct: null, dim: true };
    case 'cerrado': return { label: 'Ciclo cerrado', l2: '', pct: null, dim: true };
    default: return { label: 'Sin ciclo', l2: '', pct: null, dim: true };
  }
}

function filaCompuesto(S, hoy, c) {
  const e = estadoCiclo(S, c.compoundId, hoy);
  const mo = modalidad(S, c, hoy);
  const f = faseFila(e);
  const usaFase = e.fase !== 'sin_ciclo';
  const r = c.estado !== 'activo' ? ESTADO_TXT[c.estado] : usaFase ? f.label : mo.label;
  const l2 = [usaFase ? f.l2 : mo.l2, c.estado !== 'activo' && usaFase ? f.label : ''].filter(Boolean).join(' · ');
  return item({ t: esc(c.nombre), r: esc(r), rCls: c.estado === 'activo' ? (f.dim ? 'dim' : '') : 'dim', l2: esc(l2),
    href: `#compuestos/${encodeURIComponent(c.compoundId)}`, extra: f.pct != null && usaFase ? barra(f.pct, e.fase === 'pausa' ? 'muted' : '') : '' });
}

export function render(ctx) {
  const id = ctx.ruta.params[0];
  if (id) return ficha(ctx, id);
  const { S, hoy } = ctx;
  const todos = Object.values(S.compuestos).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const filtro = ctx._filtroComp || 'modalidad';
  const nuevo = ctx._abrirNuevo; ctx._abrirNuevo = false;
  const activos = todos.filter((c) => c.estado === 'activo');
  const chips = `<div class="filtros" role="group" aria-label="Filtrar por estado">${[['modalidad', 'Por modalidad'], ...Object.entries(FILTROS)].map(([k, l]) => {
    const n = k === 'modalidad' ? activos.length : todos.filter((c) => k === 'todos' ? c.estado !== 'archivado' : c.estado === k).length;
    return `<button class="fbtn ${filtro === k ? 'on' : ''}" data-a="comp-filtro" data-f="${k}" aria-pressed="${filtro === k}">${l} ${n}</button>`;
  }).join('')}</div>`;

  let cuerpo;
  if (!todos.length) {
    cuerpo = '<p>La biblioteca está vacía. La app no trae compuestos precargados.</p>';
  } else if (filtro === 'modalidad') {
    const grupo = (c) => { const ph = estadoCiclo(S, c.compoundId, hoy).fase; const mo = modalidad(S, c, hoy).clave;
      return ph === 'on' ? 0 : (ph === 'pausa' || ph === 'pausa_terminada') ? 1 : mo === 'demanda' ? 2 : 3; };
    const orden = [...activos].sort((a, b) => grupo(a) - grupo(b) || a.nombre.localeCompare(b.nombre));
    cuerpo = `<div class="list">${orden.map((c) => filaCompuesto(S, hoy, c)).join('') || item({ t: 'No hay compuestos activos' })}</div>
      <button class="btn block" data-a="comp-filtro" data-f="todos">Ver otros estados</button>`;
  } else {
    const lista = todos.filter((c) => filtro === 'todos' ? c.estado !== 'archivado' : c.estado === filtro);
    cuerpo = lista.length ? `<div class="list">${lista.map((c) => filaCompuesto(S, hoy, c)).join('')}</div>${filtro === 'todos' ? '<p class="hint">"Todos" no incluye Archivo.</p>' : ''}`
      : `<div class="estado-msg"><p>No hay compuestos con este filtro.</p><button class="btn ghost" data-a="comp-filtro" data-f="modalidad">Limpiar filtros</button></div>`;
  }
  const sub = filtro === 'modalidad' ? `${activos.length} activos · Vista por modalidad` : `${FILTROS[filtro]}`;
  return `<h1>Compuestos</h1><p class="sub-acc">${sub}</p>${chips}${cuerpo}
    <details class="form-wrap" ${nuevo ? 'open' : ''}><summary>Nuevo compuesto</summary>
      ${formCompuesto({ color: PALETA[todos.length % PALETA.length], estado: 'activo' }, 'comp-nuevo', S)}</details>`;
}

function formCompuesto(c, accion, S) {
  const f = c.ficha || {};
  const p = f.plan || {};
  const sitios = c.via ? sitiosDeVia(c.via) : {};
  const hab = new Set(f.sitiosHabituales || []);
  return `<form class="form" data-id="${esc(c.compoundId || '')}">
    <label>Nombre<input name="nombre" value="${esc(c.nombre)}" required autocomplete="off"></label>
    <div class="grid2">
      <label>Vía<select name="via">${Object.entries(VIAS).map(([k, v]) => `<option value="${k}" ${c.via === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label>Color<input name="color" type="color" value="${esc(c.color || '#00ffa3')}"></label>
    </div>
    <div class="grid2">
      <label>Estado<select name="estado">${Object.entries(ESTADOS_COMPUESTO).map(([k, v]) => `<option value="${k}" ${(c.estado || 'activo') === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label>Código de proveedor<input name="codigoProveedor" value="${esc(c.codigoProveedor)}" autocomplete="off"></label>
    </div>
    <label>Etiquetas (separadas por coma)<input name="tags" value="${esc((c.tags || []).join(', '))}" placeholder="GH, Recuperación…" autocomplete="off"></label>
    <label>Alertas (se muestran en rojo siempre)<textarea name="alertas" rows="2" placeholder="p. ej. vía nasal exclusiva, nunca agitar…">${esc(f.alertas)}</textarea></label>
    <fieldset><legend>Plan de ciclo (lo cargás vos)</legend>
      <div class="grid3">
        <label>ON mín. (días)${numInput('plan_onDias', p.onDias ?? '')}</label>
        <label>ON máx. (días)${numInput('plan_onDiasMax', p.onDiasMax ?? '', 'placeholder="opcional"')}</label>
        <label>Pausa (días)${numInput('plan_pausaDias', p.pausaDias ?? '')}</label>
      </div>
      <label>Descanso mínimo (días, opcional)${numInput('plan_pausaMinDias', p.pausaMinDias ?? '', 'placeholder="= pausa"')}<span class="hint">Si lo cargás, la barra de descanso se pone ámbar al cumplir el mínimo y verde al completar la pausa.</span></label>
      <label class="chk"><input type="checkbox" name="plan_repetir" value="1" ${p.repetir === false ? '' : 'checked'}>Repetir: al terminar la pausa arranca solo otro ciclo</label>
      <p class="hint">Si ON mín. y máx. son distintos, la app te avisa cuando cumplís el mínimo y pasa a pausa sola en el máximo.</p>
    </fieldset>
    <label>Reconstitución (tu procedimiento)<textarea name="reconstitucion" rows="3">${esc(f.reconstitucion)}</textarea></label>
    <label>Precauciones al reconstituir<textarea name="precaucionesReconst" rows="3">${esc(f.precaucionesReconst)}</textarea></label>
    <label>Precauciones al usar<textarea name="precaucionesUso" rows="3">${esc(f.precaucionesUso)}</textarea></label>
    ${Object.keys(sitios).length ? `<fieldset><legend>Sitios habituales</legend><div class="checks">${Object.entries(sitios).map(([k, v]) => `<label class="chk"><input type="checkbox" name="sitiosHabituales" value="${k}" ${hab.has(k) ? 'checked' : ''}>${esc(v)}</label>`).join('')}</div></fieldset>` : ''}
    ${S && Object.values(S.compuestos).filter((x) => x.compoundId !== c.compoundId).length ? `<fieldset><legend>No combinar el mismo día con</legend><div class="checks">${Object.values(S.compuestos).filter((x) => x.compoundId !== c.compoundId).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((x) => `<label class="chk"><input type="checkbox" name="noCombinarCon" value="${x.compoundId}" ${(f.noCombinarCon || []).includes(x.compoundId) ? 'checked' : ''}>${esc(x.nombre)}</label>`).join('')}</div><p class="hint">La regla es simétrica: alcanza con marcarla en uno de los dos.</p></fieldset>` : ''}
    <label>Fuente de estos datos<input name="fuente" value="${esc(f.fuente)}" placeholder="p. ej. doc del proyecto Peptidos, médico…" autocomplete="off"></label>
    <label>Notas<textarea name="notas" rows="2">${esc(c.notas)}</textarea></label>
    <button class="btn" data-a="${accion}">${accion === 'comp-nuevo' ? 'Crear compuesto' : 'Guardar cambios'}</button>
  </form>`;
}

function leerForm(form) {
  const o = formObj(form);
  const sitios = o.sitiosHabituales ? [].concat(o.sitiosHabituales) : [];
  return {
    nombre: o.nombre, via: o.via, color: o.color, codigoProveedor: o.codigoProveedor || '', notas: o.notas || '',
    estado: o.estado || 'activo',
    tags: (o.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
    ficha: normalizarFicha({
      plan: { onDias: o.plan_onDias, onDiasMax: o.plan_onDiasMax, pausaDias: o.plan_pausaDias, pausaMinDias: o.plan_pausaMinDias, repetir: o.plan_repetir === '1' },
      reconstitucion: o.reconstitucion, precaucionesReconst: o.precaucionesReconst, precaucionesUso: o.precaucionesUso,
      sitiosHabituales: sitios, fuente: o.fuente, alertas: o.alertas,
      noCombinarCon: o.noCombinarCon ? [].concat(o.noCombinarCon) : [],
    }),
  };
}

function bloque(titulo, contenido) {
  return `<section class="card blk"><h3>${titulo}</h3>${contenido}</section>`;
}
const texto = (t) => t?.trim() ? `<p class="pre">${esc(t)}</p>` : '<p class="muted">— sin cargar —</p>';

function ficha(ctx, id) {
  const { S, hoy } = ctx;
  const c = S.compuestos[id];
  if (!c) return '<p>Compuesto inexistente.</p><a class="lnk chev" href="#compuestos">Volver a compuestos</a>';
  const e = estadoCiclo(S, id, hoy);
  const fi = c.ficha || {};
  const year = Number(hoy.slice(0, 4));
  const ra = resumenAnual(S, id, year);
  const ur = ultimaReconstitucion(S, id);
  const viales = Object.values(S.viales).filter((v) => v.compoundId === id);
  const cnt = (st) => viales.filter((v) => v.estado === st).length;
  const sitios = sitiosDeVia(c.via);
  const uso = S.sitiosUso[c.via] || {};
  const hab = fi.sitiosHabituales?.length ? fi.sitiosHabituales : [];
  const historial = ciclosDe(S, id).reverse();
  const proto = protocoloVigente(S, id, hoy);
  const protos = protocolosDe(S, id);
  const futuros = protos.filter((p) => p.effectiveFrom > hoy && !p.cerrado);
  const semHoy = proto ? semanaEnCurso(S, id, hoy, proto) : null;
  const tramoHoy = proto ? tramoPara(proto, semHoy ?? 1) : null;
  const vref = vialDeReferencia(S, id, hoy);
  const stock = proyeccionStock(S, id, hoy);
  const incomp = incompatibles(S, id).map((x) => S.compuestos[x]);
  const av = avisosDe(S, hoy, id);
  const mo = modalidad(S, c, hoy);
  const fz = faseFila(e);
  const href = (h) => h;

  // Acción principal única
  let principal = '';
  if (!proto && c.estado !== 'archivado') principal = `<button class="btn block" data-a="proto-form" data-cid="${esc(id)}">Definir protocolo</button>`;
  else if (e.fase === 'on' && e.plan) principal = `<button class="btn block" data-a="fin-vial" data-cid="${esc(id)}">Iniciar descanso o terminar vial</button>`;
  else if ((e.fase === 'pausa' || e.fase === 'pausa_terminada' || (e.fase === 'sin_ciclo' && fi.plan)) && c.estado !== 'archivado') principal = `<button class="btn block" data-a="reanudar" data-cid="${esc(id)}">${e.fase === 'pausa' ? 'Retomar ciclo hoy' : 'Empezar ciclo hoy'}</button>`;

  const protoDet = (pr) => {
    const filas = pr.tramos.map((t, i) => {
      const hasta = pr.tramos[i + 1] ? `–${pr.tramos[i + 1].desdeSemana - 1}` : ' en adelante';
      const q = cantidadTxt(t.cantidad, vref);
      const actual = pr === proto && tramoHoy === t && semHoy != null;
      return `<tr class="${actual ? 'actual' : ''}"><td>${esc(t.nombre || `Tramo ${i + 1}`)}${actual ? ' (actual)' : ''}</td><td>sem ${t.desdeSemana}${hasta}</td><td><b>${esc(q.base)}</b>${q.eq ? `<br><span class="hint">${esc(q.eq)}</span>` : ''}</td></tr>`;
    }).join('');
    return `<table class="tabla"><tbody>${filas}</tbody></table><p class="hint">Vigente desde el ${fechaDM(pr.effectiveFrom, true)}${pr.notas ? ` · ${esc(pr.notas)}` : ''}</p>`;
  };

  const vialTxt = vref
    ? `Reconstituido el ${fechaDM(vref.fechaReconst)} · descarte ${fechaDM(vref.fechaDescarte)}`
    : viales.some((v) => v.estado === 'en_uso') ? '<span class="crit">Vial en uso con descarte superado</span>' : 'Sin vial en uso';
  const sitiosHtml = Object.keys(sitios).length
    ? `<ul class="sitios">${Object.entries(sitios).filter(([k]) => !hab.length || hab.includes(k)).map(([k, v]) => `<li><span>${esc(v)}</span><span class="hint">${uso[k] ? `hace ${diasEntre(uso[k].slice(0, 10), hoy)} d` : 'sin uso'}</span></li>`).join('')}</ul>`
    : '<p class="hint">Esta vía no usa sitios.</p>';

  return `
    <a class="lnk" href="#compuestos">‹ Compuestos</a>
    <h1>${esc(c.nombre)}</h1>
    <p class="sub-acc">${esc(viaLabel(c.via))}${(c.tags || []).length ? ` · ${esc(c.tags.join(', '))}` : ''}</p>
    ${av.incidencias.map((g) => `<div class="panel"><div class="pt ${g.nivel === 'rojo' ? '' : 'info'}">${g.nivel === 'rojo' ? '! ' : ''}Aviso del sistema · ${esc(g.causas.join(' · '))}</div>${g.detalle ? `<div class="ps">${esc(g.detalle)}</div>` : ''}<a class="pa chev" href="${g.accion.href}">${esc(g.accion.label)}</a></div>`).join('')}
    ${av.novedades.map((n) => `<div class="panel"><div class="pt info">${esc(n.texto)}</div><div>${n.acciones.map((x) => `<button class="pa" data-a="${x.a}" data-cid="${esc(n.compoundId)}" data-key="${esc(n.key)}">${esc(x.label)}</button>`).join('')}</div></div>`).join('')}
    ${principal}
    <div class="list">
      ${item({ t: 'Estado', r: ESTADO_TXT[c.estado], rCls: c.estado === 'activo' ? '' : 'dim', l2: proto ? 'Protocolo vigente · Cambiar estado' : 'Sin protocolo vigente · Cambiar estado', a: 'estado-sheet', data: { cid: id }, aria: `Estado ${ESTADO_TXT[c.estado]}. Cambiar estado` })}
      ${item({ t: 'Modalidad', r: mo.label, rCls: mo.clave === 'sin' ? 'dim' : '', l2: esc(mo.l2), a: 'proto-form', data: { cid: id }, aria: `Modalidad ${mo.label}. Editar protocolo` })}
      ${item({ t: e.fase === 'pausa' && c.estado !== 'activo' ? 'Fase indicada' : 'Fase', r: fz.label, rCls: fz.dim ? 'dim' : '', l2: [fz.l2, e.fase === 'on' && e.plan ? `descanso del ${fechaDM(e.inicioPausa)} al ${fechaDM(sumarDias(e.finPausa, -1))}` : ''].filter(Boolean).join(' · '), extra: e.fase === 'pausa' || e.fase === 'pausa_terminada' ? barraDescanso(e) : fz.pct != null ? barra(fz.pct) : '' })}
      ${e.ciclo && e.fase !== 'futuro' ? item({ t: 'Inicio del ciclo', r: fechaDM(e.ciclo.fecha, true), rCls: 'dim', l2: `${e.estimado ? 'Fecha estimada · ' : e.auto ? 'Arrancó solo · ' : ''}Corregir fecha`, a: 'inicio-editar', data: { cid: id } }) : ''}
      ${item({ t: 'Inventario', r: `${cnt('en_uso')} en uso`, rCls: vref ? '' : 'crit', l2: `${vialTxt} · ${cnt('sellado')} sellados · Ver viales`, href: `#viales/${encodeURIComponent(id)}` })}
      ${e.ciclo && e.ciclo.reiniciar === false && e.ciclo.fin && e.fase === 'on' ? item({ t: 'Último día de aplicación', r: fechaDM(sumarDias(e.ciclo.fin, -1)), l2: `Después: ${e.plan.pausaDias} días de descanso, sin reinicio automático` }) : ''}
    </div>
    ${fi.alertas ? `<div class="nota-ficha"><b>Nota personal</b>${esc(fi.alertas)}</div>` : ''}
    ${incomp.length ? `<div class="nota-ficha"><b>Regla personal</b>No combinar el mismo día con ${incomp.map((x) => `<a href="#compuestos/${encodeURIComponent(x.compoundId)}">${esc(x.nombre)}</a>`).join(', ')}.</div>` : ''}

    <h2>Protocolo</h2>
    ${proto ? protoDet(proto) : '<p class="hint">Sin protocolo vigente: la app no arma la agenda de este compuesto.</p>'}
    ${futuros.length ? `<p class="hint"><b>Programado:</b> ${futuros.map((p) => `desde el ${fechaDM(p.effectiveFrom, true)}`).join(', ')}</p>` : ''}
    <div class="acts"><button class="btn ghost" data-a="proto-form" data-cid="${esc(id)}">${proto ? 'Cambiar protocolo' : 'Definir protocolo'}</button>
      ${proto ? `<button class="btn ghost danger" data-a="proto-cerrar" data-pid="${esc(proto.protocolId)}">Cerrar protocolo</button>` : ''}</div>

    <h2>Más información</h2>
    <div class="list">
      <details class="item static"><summary>Plan del ciclo y fuente</summary><p>${esc(planTxt(fi.plan))}</p>${fi.fuente ? `<p class="hint">Fuente: ${esc(fi.fuente)}</p>` : ''}</details>
      <details class="item static"><summary>Reconstitución</summary>${texto(fi.reconstitucion)}${ur ? `<p class="hint">Última: ${fechaDM(ur.fechaReconst, true)} · ${ur.solventes.map((x) => `${fmtMl(x.mL)} mL ${x.tipo}`).join(' + ')} → ${fmtMg(ur.concentracionMgMl)} mg/mL</p>` : ''}</details>
      <details class="item static"><summary>Precauciones</summary><h3>Al reconstituir</h3>${texto(fi.precaucionesReconst)}<h3 style="margin-top:.75rem">Al usar</h3>${texto(fi.precaucionesUso)}</details>
      <details class="item static"><summary>Sitios de aplicación</summary>${sitiosHtml}</details>
      <details class="item static"><summary>Existencias</summary><p>${fmtMg(stock.mgDisponible)} mg disponibles · ${stock.semanas == null ? esc(stock.motivo || 'sin estimación') : `${stock.semanas.toFixed(1).replace('.', ',')} semanas · hasta el ${fechaDM(stock.fechaAgotamiento, true)}`}</p></details>
      <details class="item static"><summary>Historial</summary>
        <p class="hint">En ${year}: ${ra.ciclos} ciclos · ${ra.dosis} dosis registradas · ${cnt('descartado')} viales descartados</p>
        ${historial.length ? `<ul class="hist">${historial.map((h) => { const fc = fechasCiclo(h); return `<li>${fechaDM(h.fecha, true)} → ${fc.inicioPausa ? fechaDM(sumarDias(fc.inicioPausa, -1), true) : 'en curso'}${h.fin ? ' · cerrado a mano' : ''}</li>`; }).join('')}</ul>` : '<p class="hint">Sin ciclos registrados.</p>'}
        ${protos.length ? `<h3 style="margin-top:.75rem">Protocolos</h3><ul class="hist">${protos.map((p) => `<li>${fechaDM(p.effectiveFrom, true)}${p.cerrado ? ` → ${fechaDM(p.cerrado.fecha, true)}` : ''} · ${p.modo === 'demanda' ? 'a demanda' : 'agenda fija'} · ${p.tramos.map((t) => cantidadTxt(t.cantidad, null).base).join(' → ')}</li>`).join('')}</ul>` : ''}</details>
      <details class="item static"><summary>Otras acciones</summary><div class="acts">
        <button class="btn ghost" data-a="vial-nuevo" data-cid="${esc(id)}">Nuevo vial o reconstitución</button>
        ${e.ciclo && !e.virtual && e.plan ? `<button class="btn ghost" data-a="ciclo-ics" data-cycle="${esc(e.ciclo.cycleId)}">Avisos de este ciclo al Calendario</button>` : ''}
      </div></details>
      <details class="item static"><summary>Editar ficha</summary>${formCompuesto(c, 'comp-guardar', S)}</details>
    </div>`;
}

function previewCiclo(c, fecha) {
  const p = c.ficha?.plan;
  if (!p) return `<p>No hay plan ON/pausa cargado para <b>${esc(c.nombre)}</b>. Se registra el inicio igual, pero la app no podrá avisarte la pausa. Cargalo en "Editar ficha".</p>`;
  const f = fechasCiclo({ fecha, plan: p, fin: null });
  return `<p class="big">${esc(c.nombre)}</p>
    <ul class="plan-list mono">
      <li><b>ON</b> desde el ${fechaCorta(fecha)}${f.ventanaDesde ? `, mínimo hasta el ${fechaCorta(sumarDias(f.ventanaDesde, -1))}` : ''}, máximo hasta el ${fechaCorta(sumarDias(f.inicioPausa, -1))} (${p.onDias}${p.onDiasMax && p.onDiasMax !== p.onDias ? `–${p.onDiasMax}` : ''} días).</li>
      <li><b>PAUSA</b> de ${p.pausaDias} días: ${fechaCorta(f.inicioPausa)} → ${fechaCorta(sumarDias(f.finPausa, -1))}.</li>
      <li><b>Retomar</b> desde el ${fechaCorta(f.finPausa)}.</li>
    </ul>`;
}

// Barra de descanso: azul descansando → ámbar mínimo cumplido → verde completo.
export function barraDescanso(e) {
  const d = descanso(e);
  if (!d) return '';
  const tono = d.nivel === 'listo' ? 'green' : d.nivel === 'minimo' ? 'yellow' : 'blue';
  const marca = d.min < d.rec ? `<i class="marca" style="left:${(d.min / d.rec) * 100}%"></i>` : '';
  return `<div class="bar descanso"><i class="${tono}" style="width:${d.pct * 100}%"></i>${marca}</div>`;
}

function previewFin(c, e, ultimoDia, hoy) {
  const p = e.plan;
  const inicioPausa = sumarDias(ultimoDia, 1);
  const min = p.pausaMinDias ?? p.pausaDias;
  const diasOn = diasEntre(e.ciclo.fecha, ultimoDia) + 1;
  const tope = ultimoDia >= e.inicioPausa ? `<div class="warn">⚠ Tu plan ya pasa a pausa el ${fechaCorta(e.inicioPausa)}: no se puede alargar el ON desde acá.</div>` : '';
  return `<ul class="plan-list mono">
      <li>Inicio del ciclo: ${fechaCorta(e.ciclo.fecha)} · <b>${diasOn} días de ON</b>${ultimoDia > hoy ? ' (contando hasta el último día)' : ''}</li>
      <li>Última aplicación: <b>${fechaCorta(ultimoDia)}</b></li>
      <li>Descanso ${min < p.pausaDias ? `mínimo ${min} d · ` : ''}recomendado <b>${p.pausaDias} días</b>: ${fechaCorta(inicioPausa)} → ${fechaCorta(sumarDias(inicioPausa, p.pausaDias - 1))}</li>
      ${min < p.pausaDias ? `<li>Podrías retomar desde el ${fechaCorta(sumarDias(inicioPausa, min))} (mínimo)</li>` : ''}
      <li>✓ <b>Nuevo ciclo recomendado desde el ${fechaCorta(sumarDias(inicioPausa, p.pausaDias))}</b></li>
    </ul>${tope}<p class="hint">El descanso sale del plan de la ficha${c.ficha?.fuente ? ` (fuente: ${esc(c.ficha.fuente)})` : ''}.</p>`;
}

function filaTramo(t = {}, i = 0) {
  return `<div class="tramo">
    <input name="t_nombre" value="${esc(t.nombre || (i === 0 ? 'Arranque' : ''))}" placeholder="Nombre" autocomplete="off">
    <label class="inline">desde sem ${numInput('t_desde', t.desdeSemana ?? (i === 0 ? 1 : ''), 'class="w3"')}</label>
    ${numInput('t_amount', t.cantidad?.amount ?? '', 'placeholder="cantidad"')}
    <select name="t_unit">${Object.entries(UNIDADES).map(([k, u]) => `<option value="${k}" ${(t.cantidad?.unit || 'UI_U100') === k ? 'selected' : ''}>${u.label}</option>`).join('')}</select>
    ${i > 0 ? '<button class="x" data-a="proto-tramo-del" aria-label="Quitar">×</button>' : '<span></span>'}
  </div>`;
}

export const acciones = {
  'fin-vial'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    if (e.fase !== 'on' || !e.plan) throw new Error('no hay un ciclo ON con plan');
    const enUso = Object.values(ctx.S.viales).filter((v) => v.compoundId === c.compoundId && v.estado === 'en_uso');
    const chip = (f, l) => `<button class="fbtn ${f === ctx.hoy ? 'on' : ''}" data-a="fin-chip" data-f="${f}">${l}</button>`;
    ctx.modal(`<h2>Iniciar descanso · ${esc(c.nombre)}</h2>
      <form class="form" data-live="fin-prev" data-cid="${c.compoundId}">
        <label>Último día de aplicación<input type="date" name="ultimo" value="${ctx.hoy}" min="${e.ciclo.fecha}"></label>
        <div class="filtros">${chip(ctx.hoy, 'Hoy')}${chip(sumarDias(ctx.hoy, 1), 'Mañana')}${chip(sumarDias(ctx.hoy, 2), 'Pasado')}</div>
        ${enUso.length ? `<label class="chk"><input type="checkbox" name="agotado" value="1" checked>Marcar como agotado el vial en uso (reconstituido ${enUso.map((v) => fechaCorta(v.fechaReconst)).join(', ')}) <span class="muted">· si el último día es futuro, se marca ese día desde Viales</span></label>` : ''}
        <div class="cuenta" id="fin-prev">${previewFin(c, e, ctx.hoy, ctx.hoy)}</div>
        <div class="opciones">
          ${c.estado === 'activo' && e.plan.repetir !== false ? `<button class="opcion" data-a="fin-pausar"><b>Iniciar descanso</b><span>Descanso y <b>vuelve sola</b> al terminarlo. Para seguir el protocolo como siempre.</span></button>` : ''}
          <button class="opcion danger" data-a="fin-parar"><b>Terminar el ciclo</b><span>Descanso y <b>no vuelve sola</b>. La barra se pone verde y te avisa cuando podés empezar. Para viajes o cortes.</span></button>
          <button class="opcion" data-a="vial-nuevo" data-cid="${c.compoundId}"><b>Preparar vial nuevo y seguir</b><span>Reconstituís otro vial; el ciclo sigue igual.</span></button>
        </div>
      </form>`);
  },
  'fin-chip'(el, ctx) {
    const f = el.closest('form');
    f.elements.ultimo.value = el.dataset.f;
    f.querySelectorAll('[data-a="fin-chip"]').forEach((b) => b.classList.toggle('on', b === el));
    acciones['fin-prev'](f, ctx);
  },
  'fin-prev'(form, ctx) {
    const c = ctx.S.compuestos[form.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    const u = form.elements.ultimo.value;
    const out = document.getElementById('fin-prev');
    if (out && u) out.innerHTML = u < e.ciclo.fecha ? '<span class="err">El último día no puede ser anterior al inicio del ciclo.</span>' : previewFin(c, e, u, ctx.hoy);
  },
  'fin-pausar'(el, ctx) { return acciones['fin-parar'](el, ctx, null, true); },
  async 'fin-parar'(el, ctx, _ev, reiniciar = false) {
    const form = el.closest('form');
    const cid = form.dataset.cid;
    const e = estadoCiclo(ctx.S, cid, ctx.hoy);
    const ultimoDia = form.elements.ultimo.value;
    const agotar = form.elements.agotado?.checked && ultimoDia <= ctx.hoy;
    const vialesAgotados = agotar ? Object.values(ctx.S.viales).filter((v) => v.compoundId === cid && v.estado === 'en_uso').map((v) => v.vialId) : [];
    await ctx.emit(...finalizarCiclo(e.ciclo, { ultimoDia, reiniciar, vialesAgotados, motivo: reiniciar ? 'pausa' : 'paro el ciclo' }));
    ctx.cerrarModal();
    const d = descanso(estadoCiclo(ctx.S, cid, sumarDias(ultimoDia, 1)));
    const hasta = d ? fechaCorta(sumarDias(d.desdeRec, -1)) : '—';
    ctx.toast(`${reiniciar ? `Pausa: vuelve sola el ${d ? fechaCorta(d.desdeRec) : '—'}` : `Ciclo parado. Descanso hasta el ${hasta}`}${form.elements.agotado?.checked && !agotar ? ' · marcá el vial agotado ese día' : ''}`);
  },
  'comp-filtro'(el, ctx) { ctx._filtroComp = el.dataset.f; ctx.render(); },
  'estado-sheet'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    const desc = { activo: 'Entra en la agenda y en los ciclos.', pendiente: 'Comprado o planificado, todavía sin empezar.', detenido: 'Lo dejaste de usar. No entra en la agenda.', freezer: 'Guardado en el congelador para más adelante.', archivado: 'Fuera de las listas habituales.' };
    ctx.modal(`<h2>Estado de ${esc(c.nombre)}</h2>
      ${e.fase === 'on' ? `<p class="hint">Está en curso (día ${e.dia}). Pasarlo a Detenido, Congelador o Archivado cierra el ciclo hoy.</p>` : ''}
      <div class="list sheet-list">${Object.keys(ESTADO_TXT).map((k) => item({ t: ESTADO_TXT[k], r: c.estado === k ? 'Actual' : '', l2: desc[k], a: c.estado === k ? 'cerrar-modal' : 'comp-estado', data: { cid: c.compoundId, e: k } })).join('')}</div>
      <button class="btn ghost block" data-a="cerrar-modal">Cancelar</button>`);
  },
  async 'comp-estado'(el, ctx) {
    const cid = el.dataset.cid, nuevo = el.dataset.e;
    await ctx.emit(...cambiarEstado(cid, nuevo, estadoCiclo(ctx.S, cid, ctx.hoy), ctx.hoy));
    ctx.cerrarModal();
    ctx.toast(`Estado guardado: ${ESTADO_TXT[nuevo]}`);
  },
  async 'comp-estado-rapido'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const sig = c.estado === 'activo' ? 'freezer' : 'activo';
    await ctx.emit(...cambiarEstado(c.compoundId, sig, estadoCiclo(ctx.S, c.compoundId, ctx.hoy), ctx.hoy));
    ctx.toast(`${c.nombre}: ${ESTADOS_COMPUESTO[sig].label}`);
  },
  'proto-form'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const pr = protocoloVigente(ctx.S, c.compoundId, ctx.hoy) || protocolosDe(ctx.S, c.compoundId)[0] || null;
    const modo = pr?.modo || 'fijo';
    const dias = new Set(pr?.diasSemana || [1, 2, 3, 4, 5]);
    ctx.modal(`<h2>PROTOCOLO · ${esc(c.nombre)}</h2>
      <p class="hint">Lo definís vos. Para cambiar la dosis más adelante, creás un protocolo nuevo con otra fecha de inicio: el historial queda.</p>
      <form class="form modo-${modo}" data-cid="${c.compoundId}">
        <div class="grid2">
          <label>Modo<select name="modo" data-change="proto-modo"><option value="fijo" ${modo === 'fijo' ? 'selected' : ''}>Agenda fija</option><option value="demanda" ${modo === 'demanda' ? 'selected' : ''}>A demanda</option></select></label>
          <label>Vigente desde<input name="effectiveFrom" type="date" value="${ctx.hoy}"></label>
        </div>
        <fieldset class="solo-fijo"><legend>Días y horario</legend>
          <div class="dias">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="dchk"><input type="checkbox" name="dias" value="${d}" ${dias.has(d) ? 'checked' : ''}><span>${DIAS_CORTOS[d]}</span></label>`).join('')}</div>
          <label>Horario<input name="horario" type="time" value="${esc(pr?.horario || '09:00')}"></label>
        </fieldset>
        <label>Máximo por semana <span class="muted">(opcional; en "a demanda" la app avisa si lo superás)</span>${numInput('maxPorSemana', pr?.maxPorSemana ?? '')}</label>
        <fieldset><legend>Tramos (escalada)</legend>
          <div id="tramos">${(pr?.tramos || [{}]).map((t, i) => filaTramo(t, i)).join('')}</div>
          <button class="btn sm ghost" data-a="proto-tramo-add">+ tramo</button>
          <p class="hint">Semana 1 = primera semana del ciclo ON${c.ficha?.plan ? '' : ' (o de "vigente desde", si no usás ciclos)'}. Ej.: Arranque sem 1, Principal desde sem 3.</p>
        </fieldset>
        <label>Notas<input name="notas" value="${esc(pr?.notas || '')}" autocomplete="off"></label>
        <button class="btn" data-a="proto-guardar">Guardar protocolo</button>
      </form>`);
  },
  'proto-modo'(el) { const f = el.closest('form'); f.classList.toggle('modo-fijo', el.value === 'fijo'); f.classList.toggle('modo-demanda', el.value === 'demanda'); },
  'proto-tramo-add'() { const box = document.getElementById('tramos'); box.insertAdjacentHTML('beforeend', filaTramo({}, box.children.length)); },
  'proto-tramo-del'(el) { el.closest('.tramo').remove(); },
  async 'proto-guardar'(el, ctx) {
    const form = el.closest('form');
    const o = formObj(form);
    const arr = (x) => (x == null ? [] : [].concat(x));
    const nombres = arr(o.t_nombre), desde = arr(o.t_desde), amt = arr(o.t_amount), unit = arr(o.t_unit);
    const tramos = nombres.map((n, i) => ({ nombre: n, desdeSemana: desde[i], cantidad: { amount: amt[i], unit: unit[i] } }));
    const ev = definirProtocolo(form.dataset.cid, {
      modo: o.modo, effectiveFrom: o.effectiveFrom, diasSemana: arr(o.dias).map(Number), horario: o.horario,
      maxPorSemana: o.maxPorSemana, tramos, notas: o.notas || '',
    });
    await ctx.emit(ev);
    ctx.cerrarModal();
    ctx.toast(o.effectiveFrom > ctx.hoy ? `Protocolo programado desde ${fechaCorta(o.effectiveFrom)}` : 'Protocolo guardado');
  },
  async 'proto-cerrar'(el, ctx) {
    if (el.dataset.ok !== '1') { el.dataset.ok = '1'; el.textContent = 'Tocá de nuevo para cerrar'; setTimeout(() => { el.dataset.ok = ''; el.textContent = 'Cerrar protocolo'; }, 4000); return; }
    // Cerrar el protocolo = dejar de usar el compuesto: también lo pasa a DETENIDO y cierra el ciclo.
    const pr = ctx.S.protocolos[el.dataset.pid];
    await ctx.emit(cerrarProtocolo(el.dataset.pid, { fecha: ctx.hoy, motivo: 'cerrado a mano' }),
      ...cambiarEstado(pr.compoundId, 'detenido', estadoCiclo(ctx.S, pr.compoundId, ctx.hoy), ctx.hoy));
    ctx.toast('Protocolo cerrado · compuesto DETENIDO');
  },
  async 'comp-nuevo'(el, ctx) {
    const form = el.closest('form');
    const d = leerForm(form);
    if (!d.nombre?.trim()) throw new Error('falta el nombre');
    const ev = definirCompuesto(d);
    await ctx.emit(ev);
    ctx.toast(`${d.nombre} creado`);
    ctx.nav(`#compuestos/${ev.payload.compoundId}`);
  },
  async 'comp-guardar'(el, ctx) {
    const form = el.closest('form');
    const d = leerForm(form);
    await ctx.emit(actualizarCompuesto(form.dataset.id, d));
    ctx.toast('Ficha guardada');
  },
  'ciclo-preview'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const fecha = el.dataset.otra ? document.getElementById('fecha-inicio')?.value || ctx.hoy : ctx.hoy;
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    const warn = e.fase === 'on' ? `<p class="aviso rojo">Ya hay un ciclo ON en curso (día ${e.dia}). Cerralo antes con "Paso a pausa hoy".</p>`
      : e.fase === 'pausa' ? `<p class="aviso ambar">Estás en pausa hasta el ${fechaCorta(sumarDias(e.finPausa, -1))} (faltan ${e.restantes} d). Retomar antes acorta la pausa de tu plan.</p>` : '';
    ctx.modal(`<h2>EMPEZAR CICLO</h2>${warn}${previewCiclo(c, fecha)}
      <div class="acts"><button class="btn" data-a="ciclo-empezar" data-cid="${c.compoundId}" data-fecha="${fecha}" ${e.fase === 'on' ? 'disabled' : ''}>Confirmar inicio</button>
      <button class="btn ghost" data-a="cerrar-modal">Cancelar</button></div>`);
  },
  async 'ciclo-empezar'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    const evs = [];
    if (e.fase === 'pausa' && e.ciclo && !e.ciclo.fin) { /* el ciclo anterior ya pasó a pausa sola: nada que cerrar */ }
    const ev = iniciarCiclo(c, { fecha: el.dataset.fecha });
    evs.push(ev);
    await ctx.emit(...evs);
    const ciclo = ctx.S.ciclos[ev.payload.cycleId];
    ctx.modal(`<h2>CICLO INICIADO</h2>${previewCiclo(c, ciclo.fecha)}
      ${c.ficha?.plan ? `<p class="hint">Una PWA en iPhone no puede mandar notificaciones sola. Agregá los avisos al Calendario y iOS te los recuerda.</p>
      <div class="acts"><button class="btn" data-a="ciclo-ics" data-cycle="${ciclo.cycleId}">Agregar avisos al Calendario</button>
      <button class="btn ghost" data-a="cerrar-modal">Listo</button></div>` : '<div class="acts"><button class="btn" data-a="cerrar-modal">Listo</button></div>'}`);
  },
  async 'ciclo-pausa'(el, ctx) {
    const cycleId = el.dataset.cycle;
    if (el.dataset.ok !== '1') {
      el.dataset.ok = '1'; el.textContent = 'Tocá de nuevo para confirmar';
      setTimeout(() => { el.dataset.ok = ''; el.textContent = 'Paso a pausa hoy'; }, 4000);
      return;
    }
    await ctx.emit(cerrarCiclo(cycleId, { fecha: ctx.hoy, motivo: 'pausa manual' }));
    ctx.toast('Pausa desde hoy. Si agendaste avisos, volvé a generarlos.');
  },
  async 'ciclo-ics'(el, ctx) {
    const ciclo = ctx.S.ciclos[el.dataset.cycle];
    const c = ctx.S.compuestos[ciclo.compoundIds[0]];
    const nombre = `peptide-os-${c.nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ciclo.fecha}.ics`;
    await compartirArchivo(nombre, icsCiclo(c, ciclo), 'text/calendar');
  },
};
