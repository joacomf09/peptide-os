// views/hoy.js — Hoy (ficha de rediseño p. 5). Orden de lectura: fecha y semana, incidencias, agenda,
// cambios de fase, A demanda y próximos días. Las acciones de ciclo (iniciar descanso, retomar,
// corregir inicio) viven en la ficha del compuesto; acá se exportan sus handlers compartidos.
import { DIAS_LARGOS, MESES } from '../engine.js';
import { sumarDias, pausarCiclo, iniciarCiclo, corregirInicioCiclo, crearEvento, uuid, registrarDosis, detenerCompuesto, actualizarCompuesto } from '../events.js';
import { dosisProgramadas, aDemanda, dosisRegistradas, alertasTodas, estadoRespaldo, avisosDeFase, protocoloVigente, semanaEnCurso, tramoPara, conflictos } from '../agenda.js';
import { estadoCiclo, diasEntre, descanso, cambiosDeFase } from '../plan.js';
import { esc, dot, badge, fechaCorta, fechaDM, item } from '../ui.js';
import { avisos } from '../avisos.js';
import { vialDeReferencia, cantidadTxt, vialesLineaHtml } from './comun.js';
import { avisosHtml, barraDescanso } from './compuestos.js';
import { sitiosOrdenados } from './registrar.js';

const DIAS_PROXIMOS = 7;
const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const INICIAL = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export function fechaLarga(f) {
  const d = new Date(`${f}T12:00:00`);
  return `${DIAS_LARGOS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()].toLowerCase()}`;
}
const dow = (f) => new Date(`${f}T12:00:00`).getDay();
const hora = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// Fila de agenda: hora · compuesto · cantidad (+ nota de fase de la fuente única de avisos).
export function filaAgenda(S, hoy, d, notas = []) {
  const q = cantidadTxt(d.cantidad, vialDeReferencia(S, d.compoundId, hoy));
  const confl = d.conflictos.filter((x) => x.tipo === 'programada').map((x) => x.nombre);
  const partes = [notas.join(' · '), `${esc(q.base)}${d.tramo ? ` · ${esc(d.tramo)}` : ''}`].filter(Boolean);
  const hecho = d.hecha ? ` · <span class="txt-ok">registrada ${d.dosisHechas.map((x) => hora(x.ts)).join(', ')}</span>` : '';
  return `<a class="item agenda" href="#compuestos/${encodeURIComponent(d.compoundId)}" aria-label="${esc(`${d.horario}, ${d.nombre}, ${q.base}`)}">
    <span class="time">${esc(d.horario)}</span>
    <span class="body"><span class="t"><b>${esc(d.nombre)}</b></span><span class="l2">${partes.join(' · ')}${hecho}${confl.length ? ` · <span class="crit">no combinar con ${esc(confl.join(', '))}</span>` : ''}</span></span>
  </a>`;
}

export function panelIncidencia(g) {
  return `<div class="panel" role="group" aria-label="${esc(g.titulo)}">
    <div class="pt ${g.nivel === 'rojo' ? '' : 'info'}">${g.nivel === 'rojo' ? '! ' : ''}${esc(g.titulo)}</div>
    ${g.detalle ? `<div class="ps">${esc(g.detalle)}</div>` : ''}
    <a class="pa chev" href="${g.accion.href}">${esc(g.accion.label)}</a>
  </div>`;
}

export function panelNovedad(n) {
  return `<div class="panel"><div class="pt info">${esc(n.texto)}</div>
    <div>${n.acciones.map((x) => `<button class="pa" data-a="${x.a}" data-cid="${esc(n.compoundId)}" data-key="${esc(n.key)}">${esc(x.label)}</button>`).join('')}</div></div>`;
}

// Estado de fase de un compuesto en una línea (para "Cambios de fase").
function filaFase(S, hoy, c) {
  const e = estadoCiclo(S, c.compoundId, hoy);
  const href = `#compuestos/${encodeURIComponent(c.compoundId)}`;
  if (e.fase === 'pausa') {
    const d = descanso(e);
    const vuelve = c.estado === 'activo' && e.plan.repetir !== false && e.ciclo.reiniciar !== false;
    return item({ t: esc(c.nombre), r: `En descanso desde el ${fechaDM(e.inicioPausa)}`, l2: vuelve ? `Día ${e.diaPausa} de ${e.pausaDias} · vuelve el ${fechaDM(e.finPausa)}` : `Día ${e.diaPausa} de ${e.pausaDias} · podés retomar desde el ${fechaDM(d.desdeRec)}`, href });
  }
  if (e.fase === 'pausa_terminada') return item({ t: esc(c.nombre), r: 'Descanso completo', l2: 'Ya podés empezar un ciclo nuevo', href });
  if (e.fase === 'futuro') return item({ t: esc(c.nombre), r: `Empieza el ${fechaDM(e.inicio)}`, rCls: 'dim', l2: `En ${e.empiezaEn} días`, href });
  return '';
}

export function render(ctx) {
  const { S, hoy } = ctx;
  if (!Object.keys(S.compuestos).length) {
    return `<div class="head-row"><h1>Hoy</h1><span class="date">${fechaDM(hoy, true)}</span></div>
      <p>La app arranca vacía: no trae protocolos. Cargá tus compuestos o importá un archivo de datos.</p>
      <a class="btn block" href="#compuestos">Cargar compuestos</a><a class="btn ghost block" href="#ajustes">Importar datos</a>`;
  }
  const resp = estadoRespaldo(S, hoy);
  const { incidencias, notas, novedades } = avisos(S, hoy);
  const prog = dosisProgramadas(S, hoy);
  const dem = aDemanda(S, hoy);

  // Semana lunes → domingo
  const lunes = sumarDias(hoy, dow(hoy) === 0 ? -6 : 1 - dow(hoy));
  const semana = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)).map((f) =>
    `<a href="#calendario" data-a="ir-dia" data-f="${f}" class="${f === hoy ? 'today' : ''}" aria-label="${esc(fechaLarga(f))}${f === hoy ? ', hoy' : ''}"${f === hoy ? ' aria-current="date"' : ''}><span>${INICIAL[dow(f)]}</span><span class="d">${Number(f.slice(8))}</span></a>`).join('');

  // Cambios de fase: novedades sin ver + compuestos en descanso/próximos + cambios de los próximos 7 días.
  const ids = new Set();
  const filasFase = Object.values(S.compuestos).filter((c) => c.estado !== 'archivado').sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((c) => { const h = filaFase(S, hoy, c); if (h) ids.add(c.compoundId); return h; }).join('');
  const proximosCambios = cambiosDeFase(S, sumarDias(hoy, 1), sumarDias(hoy, DIAS_PROXIMOS)).filter((x) => !ids.has(x.compoundId));
  const filasProx = proximosCambios.map((x) => item({ t: esc(x.nombre), r: x.tipo === 'inicio_on' ? `Día 1 el ${fechaDM(x.fecha)}` : `Descanso desde el ${fechaDM(x.fecha)}`, rCls: 'dim', href: `#compuestos/${encodeURIComponent(x.compoundId)}` })).join('');

  // Próximos días: los días sin horarios ni cambios de fase seguidos se agrupan en una fila ampliable.
  const dias = [];
  for (let i = 1; i <= DIAS_PROXIMOS; i++) {
    const f = sumarDias(hoy, i);
    dias.push({ f, prog: dosisProgramadas(S, f), cambios: cambiosDeFase(S, f, f) });
  }
  const bloques = [];
  for (const d of dias) {
    const vacio = !d.prog.length && !d.cambios.length;
    const ult = bloques[bloques.length - 1];
    if (vacio && ult?.vacio) ult.dias.push(d.f); else bloques.push({ vacio, dias: [d.f], d });
  }
  const etiqueta = (f) => `${DIAS_C[dow(f)]} ${fechaDM(f)}`;
  const proximos = bloques.map((b) => {
    if (b.vacio) {
      const txt = b.dias.length > 1 ? `${Number(b.dias[0].slice(8))}–${fechaDM(b.dias.at(-1))}` : etiqueta(b.dias[0]);
      return b.dias.length > 1
        ? `<details class="item static"><summary><span class="t">${txt} · Sin horarios</span></summary><span class="l2">${b.dias.map(etiqueta).join(' · ')}</span></details>`
        : item({ t: esc(txt), r: 'Sin horarios', rCls: 'dim' });
    }
    const { f, prog: p, cambios } = b.d;
    const l2 = [...p.map((x) => `${x.horario} ${esc(x.nombre)}`), ...cambios.map((x) => `${esc(x.nombre)}: ${x.tipo === 'inicio_on' ? 'día 1' : 'inicia descanso'}`)].join(' · ');
    return item({ t: esc(etiqueta(f)), r: p.length ? `${p.length} horario${p.length > 1 ? 's' : ''}` : 'Cambio de fase', rCls: p.length ? '' : 'dim', l2, a: 'ir-dia', data: { f } });
  }).join('');

  return `
    ${resp.nivel !== 'ok' && !ctx._respaldoCerrado ? `<div class="banner"><span>${resp.dias == null ? 'Todavía no hay un respaldo verificado.' : `Último respaldo hace ${resp.dias} días.`}</span><button class="btn sm" data-a="respaldar">Respaldar</button><button class="x" data-a="hoy-cerrar-respaldo" aria-label="Ocultar aviso de respaldo">×</button></div>` : ''}
    <div class="head-row"><h1>Hoy</h1><span class="date">${fechaDM(hoy, true)}</span></div>
    <nav class="week" aria-label="Semana actual">${semana}</nav>
    ${incidencias.map(panelIncidencia).join('')}
    <h2>Agenda</h2>
    <div class="list">${prog.length ? prog.map((d) => filaAgenda(S, hoy, d, notas[d.compoundId])).join('') : item({ t: 'Sin horarios hoy', l2: 'No hay dosis programadas para hoy.' })}</div>
    ${novedades.length || filasFase || filasProx ? `<h2>Cambios de fase</h2>${novedades.map(panelNovedad).join('')}<div class="list">${filasFase}${filasProx}</div>` : ''}
    <a class="btn block" href="#calendario" data-a="ir-dia" data-f="${hoy}">Ver calendario</a>
    ${dem.length ? `<h2>A demanda</h2><div class="list">${dem.map((d) => {
      const q = cantidadTxt(d.cantidad, vialDeReferencia(S, d.compoundId, hoy));
      const uso = d.max != null ? `${d.usos} de ${d.max} esta semana` : `${d.usos} esta semana`;
      const avisoD = [d.agotado ? 'máximo semanal alcanzado' : '', d.conflictos.length ? `hoy: ${d.conflictos.map((x) => x.nombre).join(', ')}` : ''].filter(Boolean).join(' · ');
      return `<div class="item static"><span class="l1"><a class="t" href="#compuestos/${encodeURIComponent(d.compoundId)}">${esc(d.nombre)}</a><span class="r ${d.agotado ? 'crit' : ''}">${uso}</span></span>
        <span class="l2">${esc(q.base)}${avisoD ? ` · <span class="crit">${esc(avisoD)}</span>` : ''}</span>
        <span class="acts"><button class="btn sm ghost" data-a="uso-rapido" data-cid="${esc(d.compoundId)}" data-amount="${d.cantidad.amount}" data-unit="${d.cantidad.unit}">Registrar uso</button></span></div>`;
    }).join('')}</div>` : ''}
    <h2>Próximos días</h2>
    <div class="list">${proximos}</div>`;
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
  'ir-dia'(el, ctx) { ctx._calDia = el.dataset.f; ctx._calMes = el.dataset.f.slice(0, 7); ctx.nav('#calendario'); },
  'hoy-cerrar-respaldo'(el, ctx) { ctx._respaldoCerrado = true; el.closest('.banner')?.remove(); },

  'pausa-ya'(el, ctx) {
    const c = ctx.S.compuestos[el.dataset.cid];
    const e = estadoCiclo(ctx.S, c.compoundId, ctx.hoy);
    if (e.fase !== 'on' || !e.plan) throw new Error('no hay un ciclo ON con plan para pausar');
    const vuelve = sumarDias(ctx.hoy, e.plan.pausaDias);
    ctx.modal(`<h2>Iniciar descanso · ${esc(c.nombre)}</h2>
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
    ctx.modal(`<h2>Empezar ciclo · ${esc(c.nombre)}</h2>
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
    ctx.modal(`<h2>Detener · ${esc(c.nombre)}</h2>
      <p>${e.fase === 'on' ? `Termina el ciclo hoy (día ${e.dia} de ${e.maxDias}) y` : 'Queda'} <b>sin reinicio automático</b>.${e.fase === 'on' ? ` La pausa de ${e.plan.pausaDias} días se sigue mostrando hasta el ${fechaCorta(sumarDias(ctx.hoy, e.plan.pausaDias - 1))}.` : ''}</p>
      <p class="hint">Sale de la rutina diaria. Cuando quieras volver, tocá Empezar ciclo y arranca un ciclo nuevo ese día.</p>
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
