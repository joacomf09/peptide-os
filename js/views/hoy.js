// views/hoy.js — pantalla de REFERENCIA: qué toca hoy y en qué punto del protocolo está cada compuesto.
// No es un registro diario: lo programado se da por hecho (no hay que tildar nada).
// ⏸ adelanta la pausa del ciclo; ▶ arranca un ciclo nuevo; ✎ corrige la fecha de inicio.
import { DIAS_LARGOS, MESES } from '../engine.js';
import { sumarDias, pausarCiclo, iniciarCiclo, corregirInicioCiclo, crearEvento, uuid, registrarDosis, detenerCompuesto, actualizarCompuesto } from '../events.js';
import { dosisProgramadas, aDemanda, dosisRegistradas, alertasTodas, estadoRespaldo, avisosDeFase, protocoloVigente, semanaEnCurso, tramoPara, conflictos } from '../agenda.js';
import { estadoCiclo, diasEntre, descanso } from '../plan.js';
import { esc, dot, badge, fechaCorta } from '../ui.js';
import { vialDeReferencia, cantidadTxt, vialesLineaHtml } from './comun.js';
import { avisosHtml, barraDescanso } from './compuestos.js';
import { sitiosOrdenados } from './registrar.js';

const DIAS_RUTINA = 7;

export function fechaLarga(f) {
  const d = new Date(`${f}T12:00:00`);
  return `${DIAS_LARGOS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`;
}

const hora = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function filaDosis(S, hoy, d) {
  const q = cantidadTxt(d.cantidad, vialDeReferencia(S, d.compoundId, hoy));
  const confl = d.conflictos.filter((x) => x.tipo === 'programada');
  return `<div class="dose-row">
    <span class="d-time mono">${esc(d.horario)}</span>
    ${dot(d.color)}
    <span class="d-name"><b>${esc(d.nombre)}</b><small class="muted">${d.tramo ? `${esc(d.tramo)} · ` : ''}sem ${d.semana}</small>
      ${confl.length ? `<small class="err">⛔ mismo día que ${confl.map((x) => esc(x.nombre)).join(', ')}</small>` : ''}</span>
    <span class="d-q mono"><b>${esc(q.base)}</b>${q.eq ? `<small class="muted">${esc(q.eq)}</small>` : ''}${d.hecha ? `<small class="d-ok">✓ ${d.dosisHechas.map((x) => hora(x.ts)).join(', ')}</small>` : ''}</span>
  </div>`;
}

// Tarjeta de estado del protocolo de un compuesto.
function tarjeta(S, hoy, c) {
  const e = estadoCiclo(S, c.compoundId, hoy);
  const pr = protocoloVigente(S, c.compoundId, hoy);
  const tieneCiclo = e.fase !== 'sin_ciclo';
  let linea = '', barra = '', sub = '', boton = '';
  if (e.fase === 'on' && !e.sinPlan) {
    const sem = semanaEnCurso(S, c.compoundId, hoy, pr);
    const tr = pr && sem != null ? tramoPara(pr, sem) : null;
    linea = `${badge('ON', 'green')} <span class="mono">día ${e.dia}/${e.maxDias} · sem ${Math.floor((e.dia - 1) / 7) + 1}${tr?.nombre ? ` · ${esc(tr.nombre)}` : ''}</span>`;
    barra = `<div class="bar"><i class="green" style="width:${(e.dia / e.maxDias) * 100}%"></i></div>`;
    sub = e.ciclo.reiniciar === false || e.plan.repetir === false || c.estado !== 'activo'
      ? `⏹ Último día ${fechaCorta(sumarDias(e.inicioPausa, -1))} · descanso ${e.plan.pausaDias} d · podés retomar desde el ${fechaCorta(e.finPausa)}`
      : `Pausa desde el ${fechaCorta(e.inicioPausa)} (${e.plan.pausaDias} d) · vuelve el ${fechaCorta(e.finPausa)}`;
    boton = `<button class="pp" data-a="pausa-ya" data-cid="${c.compoundId}" aria-label="Adelantar la pausa" title="Adelantar la pausa">⏸</button>`;
    if (e.dia >= 2 && e.dia <= 3) sub = `<button class="btn sm ghost" data-a="dia1-hoy" data-cid="${c.compoundId}">Arranqué hoy → día 1 = hoy</button> ` + sub;
  } else if (e.fase === 'on') {
    linea = `${badge('ON', 'green')} <span class="mono">día ${e.dia} · sin plan de pausa</span>`;
  } else if (e.fase === 'pausa') {
    const d = descanso(e);
    linea = `${badge('DESCANSO', d.nivel === 'minimo' ? 'yellow' : 'blue')} <span class="mono">día ${e.diaPausa}/${e.pausaDias} · faltan ${e.restantes} d</span>`;
    barra = barraDescanso(e);
    sub = c.estado === 'activo' && e.plan.repetir !== false && e.ciclo.reiniciar !== false
      ? `Arranca solo un nuevo ON el ${fechaCorta(e.finPausa)}`
      : `Podés empezar de nuevo desde el ${fechaCorta(d.desdeRec)}${d.min < d.rec ? ` (mínimo ${fechaCorta(d.desdeMin)})` : ''}`;
    boton = `<button class="pp play" data-a="reanudar" data-cid="${c.compoundId}" aria-label="Retomar ya" title="Retomar ya">▶</button>`;
  } else if (e.fase === 'futuro') {
    linea = `${badge('PRÓXIMO', 'muted')} <span class="mono">empieza el ${fechaCorta(e.inicio)} (en ${e.empiezaEn} d)</span>`;
  } else if (e.fase === 'pausa_terminada') {
    linea = `${badge('✓ DESCANSO COMPLETO', 'green')} <span class="mono ok">ya podés empezar</span>`;
    barra = barraDescanso(e);
    boton = `<button class="pp play" data-a="reanudar" data-cid="${c.compoundId}" aria-label="Empezar ciclo">▶</button>`;
  } else if (c.ficha?.plan) {
    linea = `<span class="muted">Sin ciclo empezado</span>`;
    boton = `<button class="pp play" data-a="reanudar" data-cid="${c.compoundId}" aria-label="Empezar ciclo">▶</button>`;
  }
  // A demanda
  let demanda = '';
  if (pr?.modo === 'demanda') {
    const dem = aDemanda(S, hoy).find((x) => x.compoundId === c.compoundId);
    if (dem) {
      const q = cantidadTxt(dem.cantidad, vialDeReferencia(S, c.compoundId, hoy));
      demanda = `<div class="row dem-row"><span class="mono">${esc(q.base)}${q.eq ? ` <small class="muted">${esc(q.eq)}</small>` : ''}</span><span class="sp"></span>
        ${dem.max != null ? badge(`${dem.usos}/${dem.max} SEM`, dem.agotado ? 'red' : 'muted') : badge(`${dem.usos} SEM`, 'muted')}
        <button class="btn sm ghost" data-a="uso-rapido" data-cid="${c.compoundId}" data-amount="${dem.cantidad.amount}" data-unit="${dem.cantidad.unit}">✓ Usé</button></div>`;
      if (!linea) linea = `${badge('A DEMANDA', 'muted')}`;
    }
  }
  const stop = c.estado === 'activo' && (e.fase === 'on' || e.fase === 'pausa') && e.plan
    ? `<button class="pp stop" data-a="stop" data-cid="${c.compoundId}" aria-label="Detener" title="Detener: no se reinicia">⏹</button>` : '';
  if (c.estado === 'detenido') {
    boton = `<button class="pp play" data-a="reanudar" data-cid="${c.compoundId}" aria-label="Retomar" title="Retomar">▶</button>`;
    sub = e.fase === 'pausa' ? `Detenido · la pausa termina el ${fechaCorta(sumarDias(e.finPausa, -1))}` : 'Detenido · no se reinicia';
    linea = `${badge('DETENIDO', 'red')}${e.fase === 'pausa' ? ` <span class="mono">pausa día ${e.diaPausa}/${e.pausaDias}</span>` : ''}`;
  } else if (e.plan?.repetir === false && (e.fase === 'on' || e.fase === 'pausa')) {
    sub += `${sub ? ' · ' : ''}sin repetición`;
  }
  const inicio = tieneCiclo && e.ciclo && e.fase !== 'futuro'
    ? `<button class="lnk-btn" data-a="inicio-editar" data-cid="${c.compoundId}">Inicio ${fechaCorta(e.ciclo.fecha)}${e.estimado ? ' (estimado)' : e.auto ? ' (automático)' : ''} ✎</button>` : '';
  return `<div class="card curso">
    <div class="row"><a href="#compuestos/${c.compoundId}" class="nm">${dot(c.color)}<b>${esc(c.nombre)}</b></a><span class="sp"></span>${boton}${stop}</div>
    ${linea ? `<div class="row fase">${linea}</div>` : ''}
    ${barra}
    <div class="row vial-row">${vialesLineaHtml(S, c.compoundId, hoy)}<span class="sp"></span><button class="btn sm ghost" data-a="vial-nuevo" data-cid="${c.compoundId}">🧪 Nuevo vial</button></div>
    ${sub || inicio ? `<div class="sub-l muted small">${sub}${sub && inicio ? ' · ' : ''}${inicio}</div>` : ''}
    ${demanda}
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
  const progIds = new Set(prog.map((p) => p.compoundId));
  const extras = dosisRegistradas(S, hoy).filter((d) => !progIds.has(d.compoundId));

  const orden = (c) => { if (c.estado === 'detenido') return 5; const f = estadoCiclo(S, c.compoundId, hoy).fase; return { on: 0, pausa: 1, pausa_terminada: 2, sin_ciclo: 3, futuro: 4 }[f] ?? 3; };
  const enCurso = Object.values(S.compuestos)
    .filter((c) => c.estado === 'activo'
      || (c.estado === 'pendiente' && estadoCiclo(S, c.compoundId, hoy).fase !== 'sin_ciclo')
      || (c.estado === 'detenido' && estadoCiclo(S, c.compoundId, hoy).fase === 'pausa'))
    .sort((a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre));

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
    <div class="hoy-head"><h1>HOY</h1><span class="muted">${fechaLarga(hoy)}</span></div>
    ${avisosHtml(avisos)}
    <section class="card dia hoy">
      ${prog.length ? prog.map((d) => filaDosis(S, hoy, d)).join('') : '<div class="descanso">DÍA DE DESCANSO</div>'}
      ${extras.length ? `<div class="sub muted">También registraste: ${extras.map((d) => `${esc(S.compuestos[d.compoundId]?.nombre)} ${hora(d.ts)}`).join(' · ')}</div>` : ''}
    </section>
    ${enCurso.length ? `<h2>PROTOCOLO EN CURSO</h2><div class="grid-curso">${enCurso.map((c) => tarjeta(S, hoy, c)).join('')}</div>
      <div class="acts"><button class="btn ghost sm" data-a="aj-ics-fases">📅 Avisos de cambios de fase al Calendario</button></div>` : ''}
    <h2>PRÓXIMOS DÍAS</h2>
    ${proximos.map(({ f, prog: p }) => `<section class="card dia">
      <div class="dia-head"><b>${fechaLarga(f)}</b></div>
      ${p.length ? p.map((d) => filaDosis(S, hoy, d)).join('') : '<div class="descanso">DÍA DE DESCANSO</div>'}
    </section>`).join('')}`;
}

function vistoEvento(S, key) {
  const lista = [...new Set([...(S.settings.avisosVistos || []), key])].slice(-200);
  return crearEvento('SETTINGS', { clave: 'avisosVistos', valor: lista });
}

// Mueve el día 1 del ciclo vigente (o del próximo) a `fecha`. Ciclo virtual → CYCLE_START real;
// ciclo real → CYCLE_CORRECT. Opcionalmente marca un aviso como visto en el mismo paso.
async function moverInicio(ctx, cid, fecha, key) {
  const e = estadoCiclo(ctx.S, cid, ctx.hoy);
  if (!e.ciclo) throw new Error('no hay ciclo para mover');
  const evs = [e.ciclo.virtual
    ? crearEvento('CYCLE_START', { cycleId: uuid(), compoundIds: [cid], tipo: 'on', fecha, plan: e.ciclo.plan, notas: 'inicio confirmado' })
    : corregirInicioCiclo(e.ciclo.cycleId, { fecha, motivo: 'inicio confirmado' })];
  if (key) evs.push(vistoEvento(ctx.S, key));
  await ctx.emit(...evs);
  // El cambio de fase que genera la fecha nueva ya lo decidió el usuario: no avisarlo de nuevo.
  const nuevos = avisosDeFase(ctx.S, ctx.hoy).filter((a) => a.compoundId === cid);
  if (nuevos.length) {
    const lista = [...new Set([...(ctx.S.settings.avisosVistos || []), ...nuevos.map((a) => a.key)])].slice(-200);
    await ctx.emit(crearEvento('SETTINGS', { clave: 'avisosVistos', valor: lista }));
  }
  const n = estadoCiclo(ctx.S, cid, ctx.hoy);
  const nom = ctx.S.compuestos[cid].nombre;
  ctx.toast(n.fase === 'on' ? `${nom}: día ${n.dia} de ${n.maxDias}` : n.fase === 'futuro' ? `${nom}: día 1 el ${fechaCorta(n.inicio)}` : n.fase === 'pausa' ? `${nom}: ya estás en pausa (día ${n.diaPausa})` : 'Inicio guardado');
}

function planLinea(plan, desde) {
  const fin = sumarDias(desde, plan.onDiasMax ?? plan.onDias);
  return `ON hasta el ${fechaCorta(sumarDias(fin, -1))} · pausa de ${plan.pausaDias} d hasta el ${fechaCorta(sumarDias(fin, plan.pausaDias - 1))}`;
}

export const acciones = {
  'hoy-cerrar-respaldo'(el, ctx) { ctx._respaldoCerrado = true; el.closest('.banner')?.remove(); },

  'pausa-ya'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    if (e.fase !== 'on' || !e.plan) throw new Error('no hay un ciclo ON con plan para pausar');
    const vuelve = sumarDias(ctx.hoy, e.plan.pausaDias);
    ctx.modal(`<h2>⏸ PAUSA · ${esc(c.nombre)}</h2>
      <p>Hoy es el día ${e.dia} de ${e.maxDias}. La pausa iba a empezar el ${fechaCorta(e.inicioPausa)}.</p>
      <p class="big">Pausa de ${e.plan.pausaDias} días desde hoy</p>
      <p class="mono">${c.estado === 'activo' ? `Retoma solo el ${fechaCorta(vuelve)}` : `Termina el ${fechaCorta(sumarDias(vuelve, -1))}`}</p>
      <div class="acts"><button class="btn" data-a="pausa-ok" data-cid="${c.compoundId}">Empezar la pausa</button><button class="btn ghost" data-a="cerrar-modal">Cancelar</button></div>`);
  },
  async 'pausa-ok'(el, ctx) {
    const e = estadoCiclo(ctx.S, el.dataset.cid, ctx.hoy);
    await ctx.emit(...pausarCiclo(e.ciclo, ctx.hoy));
    ctx.cerrarModal();
    ctx.toast('Pausa desde hoy');
  },

  'reanudar'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    if (!c.ficha?.plan) { ctx.nav(`#compuestos/${c.compoundId}`); return ctx.toast('Primero cargá el plan ON/pausa en la ficha', 'err'); }
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    ctx.modal(`<h2>▶ NUEVO CICLO · ${esc(c.nombre)}</h2>
      ${e.fase === 'pausa' ? `<p class="aviso ambar">Estás en el día ${e.diaPausa} de ${e.pausaDias} de pausa. Retomar ahora la acorta.</p>` : ''}
      <p class="mono">${planLinea(c.ficha.plan, ctx.hoy)}</p>
      <div class="acts"><button class="btn" data-a="reanudar-ok" data-cid="${c.compoundId}">Empezar hoy</button><button class="btn ghost" data-a="cerrar-modal">Cancelar</button></div>`);
  },
  async 'reanudar-ok'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const evs = [iniciarCiclo(c, { fecha: ctx.hoy })];
    if (c.estado !== 'activo') evs.push(actualizarCompuesto(c.compoundId, { estado: 'activo' }));
    await ctx.emit(...evs);
    ctx.cerrarModal();
    ctx.toast(`${c.nombre}: ciclo ON desde hoy`);
  },

  'stop'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    ctx.modal(`<h2>⏹ DETENER · ${esc(c.nombre)}</h2>
      <p>${e.fase === 'on' ? `Termina el ciclo hoy (día ${e.dia} de ${e.maxDias}) y` : 'Queda'} <b>sin reinicio automático</b>.${e.fase === 'on' ? ` La pausa de ${e.plan.pausaDias} días se sigue mostrando hasta el ${fechaCorta(sumarDias(ctx.hoy, e.plan.pausaDias - 1))}.` : ''}</p>
      <p class="hint">Sale de la rutina diaria. Cuando quieras volver, tocá ▶ y arranca un ciclo nuevo ese día.</p>
      <div class="acts"><button class="btn danger" data-a="stop-ok" data-cid="${c.compoundId}">Detener</button><button class="btn ghost" data-a="cerrar-modal">Cancelar</button></div>`);
  },
  async 'stop-ok'(el, ctx) {
    const cid = el.dataset.cid;
    await ctx.emit(...detenerCompuesto(cid, estadoCiclo(ctx.S, cid, ctx.hoy), ctx.hoy));
    ctx.cerrarModal();
    ctx.toast(`${ctx.S.compuestos[cid].nombre}: detenido`);
  },

  'inicio-editar'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    const chip = (f, l) => `<button class="fbtn" data-a="inicio-chip" data-f="${f}">${l}</button>`;
    ctx.modal(`<h2>INICIO DEL CICLO · ${esc(c.nombre)}</h2>
      <p class="hint">${e.estimado ? 'La fecha actual es estimada (primer día cargado en la app).' : e.auto ? 'Este ciclo arrancó solo al terminar la pausa anterior.' : 'Corrige la fecha de inicio de este ciclo.'} Fases, semanas y pausa se recalculan desde la fecha nueva. Podés elegir una fecha futura si vas a arrancar más adelante.</p>
      <form class="form" data-cid="${c.compoundId}">
        <div class="filtros">${chip(sumarDias(ctx.hoy, -1), 'Ayer')}${chip(ctx.hoy, 'Hoy')}${chip(sumarDias(ctx.hoy, 1), 'Mañana')}</div>
        <label>Día 1 del ciclo<input type="date" name="fecha" value="${e.ciclo.fecha}" max="${sumarDias(ctx.hoy, 90)}"></label>
        <button class="btn" data-a="inicio-ok">Guardar</button></form>`);
  },
  'inicio-chip'(el) { const f = el.closest('form'); f.elements.fecha.value = el.dataset.f; f.querySelectorAll('[data-a="inicio-chip"]').forEach((b) => b.classList.toggle('on', b === el)); },
  async 'inicio-ok'(el, ctx) {
    const form = el.closest('form');
    const fecha = form.elements.fecha.value;
    if (!fecha || fecha > sumarDias(ctx.hoy, 90)) throw new Error('fecha inválida');
    await moverInicio(ctx, form.dataset.cid, fecha);
    ctx.cerrarModal();
  },
  async 'dia1-hoy'(el, ctx) {
    await moverInicio(ctx, el.dataset.cid, ctx.hoy, el.dataset.key);
  },
  async 'aviso-visto'(el, ctx) {
    await ctx.emit(vistoEvento(ctx.S, el.dataset.key));
  },

  // Un toque: registra la dosis a demanda con el vial en uso y el sitio sugerido.
  async 'uso-rapido'(el, ctx) {
    const S = ctx.S, cid = el.dataset.cid;
    const c = S.compuestos[cid];
    const vial = vialDeReferencia(S, cid, ctx.hoy);
    const cantidad = { amount: Number(el.dataset.amount), unit: el.dataset.unit };
    const pr = protocoloVigente(S, cid, ctx.hoy);
    const dem = aDemanda(S, ctx.hoy).find((x) => x.compoundId === cid);
    const bloqueo = !vial || conflictos(S, cid, ctx.hoy).length || dem?.agotado;
    if (bloqueo) { // sin vial, conflicto o máximo: va al formulario, que explica y pide confirmación
      ctx._prefill = { compoundId: cid, amount: cantidad.amount, unit: cantidad.unit };
      return ctx.nav('#registrar');
    }
    const sitio = sitiosOrdenados(S, c, ctx.hoy)[0]?.k || null;
    await ctx.emit(registrarDosis(vial, { cantidad, via: c.via, sitio }));
    ctx.toast(`${c.nombre} registrado${pr?.maxPorSemana ? ` · ${(dem?.usos ?? 0) + 1}/${pr.maxPorSemana} esta semana` : ''}`);
  },
};
