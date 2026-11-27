// views/eventos.js — log crudo (debug), errores del reducer, export/import de eventos.
import { esc, fechaHora, compartirArchivo } from '../ui.js';

export function render(ctx) {
  const { S, raw } = ctx;
  const evs = [...raw].sort((a, b) => b.seq - a.seq);
  const errPorId = Object.fromEntries(S.errores.map((e) => [e.id, e.msg]));
  return `<h1>EVENTOS</h1>
    <section class="card">
      <h3>RESPALDO</h3>
      <p class="hint">Si borrás el ícono de la pantalla de inicio o Safari purga los datos, se pierde todo lo que no exportaste.</p>
      <div class="acts">
        <button class="btn" data-a="ev-export">Exportar eventos (.json)</button>
        <label class="btn ghost file">Importar…<input type="file" accept="application/json,.json" data-change="ev-import" hidden></label>
      </div>
    </section>
    ${S.errores.length ? `<section class="card error"><h3>${S.errores.length} ERRORES DEL REDUCER</h3><ul>${S.errores.map((e) => `<li class="mono">seq ${e.seq ?? '?'} · ${esc(e.msg)}</li>`).join('')}</ul></section>` : ''}
    <p class="muted mono">${raw.length} eventos · ${S.anulados.size} anulados</p>
    <div class="lista">${evs.map((e) => `
      <details class="card ev ${S.anulados.has(e.id) ? 'anulada' : ''} ${errPorId[e.id] ? 'conerror' : ''}">
        <summary class="mono"><span class="seq">#${e.seq}</span> <b>${esc(e.type)}</b> <span class="muted">${fechaHora(e.ts)}</span></summary>
        ${errPorId[e.id] ? `<div class="err">${esc(errPorId[e.id])}</div>` : ''}
        <pre>${esc(JSON.stringify(e, null, 2))}</pre>
      </details>`).join('')}</div>`;
}

const hoyCompacto = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');

export const acciones = {
  async 'ev-export'(el, ctx) {
    const data = await ctx.storage.exportEventos(ctx.version);
    await compartirArchivo(`peptide-os-events-${hoyCompacto()}.json`, JSON.stringify(data, null, 1), 'application/json');
  },
  async 'ev-import'(el, ctx) {
    const file = el.files?.[0];
    if (!file) return;
    const plan = await ctx.storage.analizarImport(await file.text());
    el.value = '';
    ctx._importPlan = plan;
    const res = Object.entries(plan.resumen).map(([k, n]) => `<li class="mono">${esc(k)}: ${n}</li>`).join('') || '<li>nada nuevo</li>';
    ctx.modal(`<h2>IMPORTAR</h2>
      <p>${plan.nuevos.length} eventos nuevos · ${plan.duplicados.length} ya existían · ${plan.invalidos.length} inválidos</p>
      <ul>${res}</ul>
      ${plan.invalidos.length ? `<details><summary>Ver inválidos</summary><pre>${esc(JSON.stringify(plan.invalidos.slice(0, 20), null, 1))}</pre></details>` : ''}
      <div class="acts"><button class="btn" data-a="ev-import-ok" ${plan.nuevos.length ? '' : 'disabled'}>Importar ${plan.nuevos.length}</button>
      <button class="btn ghost" data-a="cerrar-modal">Cancelar</button></div>`);
  },
  async 'ev-import-ok'(el, ctx) {
    const plan = ctx._importPlan;
    if (!plan) return;
    await ctx.storage.confirmarImport(plan);
    ctx._importPlan = null;
    ctx.cerrarModal();
    await ctx.emit(); // recarga
    ctx.toast(`${plan.nuevos.length} eventos importados`);
  },
};
