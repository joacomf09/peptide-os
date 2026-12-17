// views/ajustes.js — respaldo, import, defaults editables, versión/actualización, instalación.
import { DEFAULTS, JERINGAS } from '../engine.js';
import { crearEvento, fechaLocal } from '../events.js';
import { estadoRespaldo } from '../agenda.js';
import { icsCambiosDeFase } from '../plan.js';
import { esc, numInput, fechaHora, compartirArchivo, formObj } from '../ui.js';
import { aNumero } from '../calc.js';

const val = (S, k) => (k in S.settings ? S.settings[k] : DEFAULTS[k]?.value);
const src = (S, k) => (k in S.settings ? 'tu ajuste' : `default (${DEFAULTS[k]?.src})`);

export function render(ctx) {
  const { S, hoy } = ctx;
  const r = estadoRespaldo(S, hoy);
  const rot = { sc: S.settings.rotacionDias?.sc ?? DEFAULTS.rotacionDias.sc.value, nasal: S.settings.rotacionDias?.nasal ?? DEFAULTS.rotacionDias.nasal.value };
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  let tema = 'auto';
  try { tema = localStorage.getItem('pep_tema') || 'auto'; } catch { /* sin almacenamiento: queda Sistema */ }
  return `<h1>Ajustes</h1>
    <section class="card blk"><h3>Apariencia</h3>
      <div class="filtros" role="radiogroup" aria-label="Tema">${[['auto', 'Sistema'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([k, l]) => `<button class="fbtn ${tema === k ? 'on' : ''}" role="radio" aria-checked="${tema === k}" data-a="aj-tema" data-t="${k}">${l}</button>`).join('')}</div>
      <p class="hint">Sistema sigue la apariencia del dispositivo. Claro: Herbario. Oscuro: Nocturno.</p>
    </section>
    <section class="card blk"><h3>Respaldo</h3>
      <p>${r.dias == null ? '<span class="err">Todavía no hay un respaldo verificado.</span>' : `Último respaldo: ${fechaHora(r.ts)} (hace ${r.dias} días).`}</p>
      <p class="hint">Si borrás el ícono de la pantalla de inicio o Safari purga los datos, se pierde todo lo que no exportaste. En iPhone: Compartir → Guardar en Archivos → iCloud Drive.</p>
      <div class="acts">
        <button class="btn" data-a="respaldar">Exportar eventos (.json)</button>
        <button class="btn ghost" data-a="aj-export-estado">Exportar estado legible</button>
        <label class="btn ghost file">Importar…<input type="file" accept="application/json,.json" data-change="ev-import" hidden></label>
      </div>
      <p class="hint">El import suma lo nuevo (deduplica por id): importar dos veces el mismo archivo no duplica nada. Sirve también para cargar los archivos del repo privado de datos.</p>
      <p class="hint">Almacenamiento persistente: ${ctx.persistente ? '✓ concedido' : 'no concedido (Safari puede purgar)'}</p>
    </section>
    <section class="card blk"><h3>Avisos</h3>
      <p class="hint">Una app web en iPhone no puede mandar notificaciones por sí sola. Hay dos formas de que te enteres sin abrirla:</p>
      <p><b>1. Calendario:</b> agrega a tu Calendario cada día 1 de ciclo y cada inicio de pausa de los próximos 120 días, con alarma a las 20:00 del día anterior y a las 09:00 del día. Si adelantás una pausa o corrés un inicio, volvé a agendar (los eventos se reemplazan por id; si ves duplicados, borrá los viejos).</p>
      <div class="acts"><button class="btn" data-a="aj-ics-fases">Agendar cambios de fase</button></div>
      <p><b>2. Número en el ícono:</b> muestra cuántos cambios de fase tenés sin ver (y los de mañana). iOS lo actualiza solo al abrir la app.</p>
      <div class="acts"><button class="btn ghost" data-a="aj-badge">${typeof Notification !== 'undefined' && Notification.permission === 'granted' ? '✓ Activado' : 'Activar número en el ícono'}</button></div>
    </section>
    <section class="card blk"><h3>Parámetros</h3>
      <form class="form" id="aj-form">
        <div class="grid2">
          <label>Rotación SC (días)${numInput('rot_sc', rot.sc)}<span class="hint">${S.settings.rotacionDias ? 'tu ajuste' : 'default conservador'}</span></label>
          <label>Rotación nasal (días)${numInput('rot_nasal', rot.nasal)}</label>
        </div>
        <div class="grid2">
          <label>Validez post-reconstitución (días)${numInput('validez', val(S, 'validezPostReconstitucionDias'))}<span class="hint">${src(S, 'validezPostReconstitucionDias')}</span></label>
          <label>Aviso de vencimiento (días antes)${numInput('venc', val(S, 'alertaVencimientoDias'))}</label>
        </div>
        <div class="grid2">
          <label>Aviso de stock (semanas)${numInput('stock', val(S, 'alertaStockSemanas'))}</label>
          <label>Jeringa por defecto<select name="jer">${Object.entries(JERINGAS).map(([k, j]) => `<option value="${k}" ${val(S, 'jeringaDefault') === k ? 'selected' : ''}>${j.label}</option>`).join('')}</select></label>
        </div>
        <button class="btn" data-a="aj-guardar">Guardar parámetros</button>
      </form>
    </section>
    <section class="card blk"><h3>Versión</h3>
      <p class="mono">Corriendo v${esc(ctx.version)}${ctx.publicada && ctx.publicada !== ctx.version ? ` · publicada v${esc(ctx.publicada)}` : ''}</p>
      ${ctx.cambiosPublicados ? `<details><summary>Notas de la versión publicada</summary><p class="pre">${esc(ctx.cambiosPublicados)}</p></details>` : ''}
      <div class="acts"><button class="btn ghost" data-a="aj-buscar">Buscar actualización</button><a class="btn ghost" href="tests.html" target="_blank" rel="noopener">Tests</a><a class="btn ghost" href="#eventos">Log de eventos</a></div>
    </section>
    <section class="card blk"><h3>Instalar</h3>
      ${standalone ? '<p>✓ Abierta como app.</p>' : `<p><b>iPhone:</b> en Safari, Compartir → "Agregar a inicio". <b>Compu:</b> en Chrome, el ícono de instalar en la barra de direcciones (o usala como página).</p>`}
      <p class="hint">Cada dispositivo tiene sus propios datos. Para pasar datos entre la compu y el iPhone: exportá en uno e importá en el otro.</p>
    </section>`;
}

export const acciones = {
  'aj-tema'(el, ctx) {
    const t = el.dataset.t;
    try { if (t === 'auto') localStorage.removeItem('pep_tema'); else localStorage.setItem('pep_tema', t); } catch { /* el tema rige solo en esta sesión */ }
    document.documentElement.dataset.theme = t;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#F7F5EB');
    ctx.render();
  },
  async 'aj-guardar'(el, ctx) {
    const o = formObj(el.closest('form'));
    const n = (x, k, min = 0) => { const v = aNumero(x); if (!(v >= min)) throw new Error(`${k}: número inválido`); return v; };
    const evs = [
      crearEvento('SETTINGS', { clave: 'rotacionDias', valor: { sc: n(o.rot_sc, 'rotación SC'), nasal: n(o.rot_nasal, 'rotación nasal') } }),
      crearEvento('SETTINGS', { clave: 'validezPostReconstitucionDias', valor: n(o.validez, 'validez', 1) }),
      crearEvento('SETTINGS', { clave: 'alertaVencimientoDias', valor: n(o.venc, 'aviso vencimiento') }),
      crearEvento('SETTINGS', { clave: 'alertaStockSemanas', valor: n(o.stock, 'aviso stock') }),
      crearEvento('SETTINGS', { clave: 'jeringaDefault', valor: o.jer }),
    ];
    await ctx.emit(...evs);
    ctx.toast('Parámetros guardados');
  },
  'aj-buscar'(el, ctx) { ctx.buscarActualizacion(); },
  async 'aj-ics-fases'(el, ctx) {
    const { ics, n } = icsCambiosDeFase(ctx.S, ctx.hoy, 120);
    if (!n) return ctx.toast('No hay cambios de fase en los próximos 120 días', 'err');
    await compartirArchivo(`peptide-os-fases-${fechaLocal().replace(/-/g, '')}.ics`, ics, 'text/calendar');
    ctx.toast(`${n} cambios de fase listos para el Calendario`);
  },
  async 'aj-badge'(el, ctx) {
    if (typeof Notification === 'undefined' || !('setAppBadge' in navigator)) return ctx.toast('Este navegador no soporta el número en el ícono. En iPhone: instalada desde el ícono e iOS 16.4 o superior.', 'err');
    const r = await Notification.requestPermission();
    ctx.toast(r === 'granted' ? 'Activado' : 'Permiso denegado (se cambia en Ajustes del iPhone → Notificaciones)', r === 'granted' ? 'ok' : 'err');
    ctx.render();
  },
  async 'aj-export-estado'(el, ctx) {
    const S = ctx.S;
    const estado = {
      app: 'peptide-os', tipo: 'estado-derivado', nota: 'Solo lectura humana. La fuente de verdad es el export de eventos.',
      exportedAt: new Date().toISOString(), appVersion: ctx.version,
      compuestos: Object.values(S.compuestos), protocolos: Object.values(S.protocolos), ciclos: Object.values(S.ciclos),
      viales: Object.values(S.viales).map(({ eventIds, ...v }) => v), dosis: Object.values(S.dosis), settings: S.settings,
    };
    await compartirArchivo(`peptide-os-state-${fechaLocal().replace(/-/g, '')}.json`, JSON.stringify(estado, null, 1), 'application/json');
  },
};
