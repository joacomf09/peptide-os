// app.js — arranque, router de vistas, despacho de acciones, actualización y respaldo.
// Sin lógica de dominio. APP_VERSION = lo que está corriendo; version.json = lo publicado.
export const APP_VERSION = '0.2.5';

import * as storage from './storage.js';
import { replay } from './reducer.js';
import { avisosDeFase } from './agenda.js';
import { cambiosDeFase } from './plan.js';
import { fechaLocal, crearEvento, isoLocal } from './events.js';
import { toast, modal, cerrarModal, esc, compartirArchivo } from './ui.js';
import * as vHoy from './views/hoy.js';
import * as vCalendario from './views/calendario.js';
import * as vCompuestos from './views/compuestos.js';
import * as vViales from './views/viales.js';
import * as vResumen from './views/resumen.js';
import * as vRegistrar from './views/registrar.js';
import * as vEventos from './views/eventos.js';
import * as vAjustes from './views/ajustes.js';

const VISTAS = {
  hoy:        { mod: vHoy,        label: 'Hoy',        icon: '◷', tab: true },
  calendario: { mod: vCalendario, label: 'Calendario', icon: '▦', tab: true },
  compuestos: { mod: vCompuestos, label: 'Compuestos', icon: '◉', tab: true },
  viales:     { mod: vViales,     label: 'Viales',     icon: '▥', tab: true },
  resumen:    { mod: vResumen,    label: 'Resumen',    icon: '▤', tab: true },
  registrar:  { mod: vRegistrar,  label: 'Registrar' },
  eventos:    { mod: vEventos,    label: 'Eventos' },
  ajustes:    { mod: vAjustes,    label: 'Ajustes' },
};

const ctx = {
  S: replay([]),
  raw: [],
  hoy: fechaLocal(),
  version: APP_VERSION,
  publicada: null,
  ruta: { vista: 'hoy', params: [] },
  async emit(...events) {
    if (events.length) await storage.append(...events);
    await recargar();
  },
  nav(hash) { if (location.hash === hash) render(); else location.hash = hash; },
  toast, modal, cerrarModal,
  storage,
  render: () => render(),
  // Exporta los eventos y deja constancia del respaldo (evento SETTINGS).
  async respaldar() {
    const data = await storage.exportEventos(APP_VERSION);
    const nombre = `peptide-os-events-${fechaLocal().replace(/-/g, '')}.json`;
    const r = await compartirArchivo(nombre, JSON.stringify(data, null, 1), 'application/json');
    if (r === 'cancel') return toast('Respaldo cancelado', 'err');
    await ctx.emit(crearEvento('SETTINGS', { clave: 'ultimoRespaldo', valor: isoLocal() }));
    toast(`Respaldo: ${data.count} eventos`);
  },
  buscarActualizacion: () => verificarVersion(true),
  aplicarActualizacion: () => aplicarActualizacion(),
};

async function recargar() {
  ctx.raw = await storage.readAll();
  ctx.S = replay(ctx.raw);
  ctx.hoy = fechaLocal();
  render();
}

function parseRuta() {
  const [vista, ...params] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/');
  ctx.ruta = { vista: VISTAS[vista] ? vista : 'hoy', params: params.map(decodeURIComponent) };
}

function render() {
  const main = document.getElementById('main');
  const V = VISTAS[ctx.ruta.vista];
  try {
    main.innerHTML = V.mod.render(ctx);
    V.mod.montar?.(main, ctx);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card error"><b>Error al dibujar la vista</b><pre>${esc(e.stack || e.message)}</pre></div>`;
  }
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.v === ctx.ruta.vista));
  actualizarBadge();
  const nErr = ctx.S.errores.length;
  const eb = document.getElementById('err-badge');
  eb.hidden = nErr === 0;
  eb.textContent = `${nErr} error${nErr === 1 ? '' : 'es'}`;
}

// Número en el ícono (iOS 16.4+ instalada, con permiso de notificaciones): cambios de fase sin ver
// + los de mañana. Solo se actualiza cuando la app se abre: iOS no deja recalcularlo en segundo plano.
function actualizarBadge() {
  if (!('setAppBadge' in navigator)) return;
  try {
    const manana = new Date(Date.now() + 86400000);
    const fm = `${manana.getFullYear()}-${String(manana.getMonth() + 1).padStart(2, '0')}-${String(manana.getDate()).padStart(2, '0')}`;
    const n = avisosDeFase(ctx.S, ctx.hoy).length + cambiosDeFase(ctx.S, fm, fm).length;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  } catch { /* sin soporte */ }
}

function tabs() {
  document.getElementById('tabs').innerHTML = Object.entries(VISTAS).filter(([, v]) => v.tab)
    .map(([k, v]) => `<a href="#${k}" data-v="${k}"><span class="ico">${v.icon}</span>${v.label}</a>`).join('');
}

// Despacho global: data-a="accion" (click), data-change (change), form[data-live] (input).
const GLOBALES = {
  'cerrar-modal': () => cerrarModal(),
  nav: (el) => ctx.nav(el.dataset.href),
  respaldar: () => ctx.respaldar(),
  'app-actualizar': () => aplicarActualizacion(),
  'banner-cerrar': (el) => { el.closest('.banner')?.remove(); ctx._bannerCerrado = true; },
};

function handler(a) {
  const V = VISTAS[ctx.ruta.vista].mod;
  if (V.acciones?.[a]) return V.acciones[a];
  if (GLOBALES[a]) return GLOBALES[a];
  for (const v of Object.values(VISTAS)) if (v.mod.acciones?.[a]) return v.mod.acciones[a];
  return null;
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'button')) return;
  const fn = handler(el.dataset.a);
  if (!fn) return console.warn('acción sin handler', el.dataset.a);
  ev.preventDefault();
  Promise.resolve(fn(el, ctx, ev)).catch((e) => { console.error(e); toast(e.message, 'err'); });
});
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (!el) return;
  const fn = handler(el.dataset.change);
  if (fn) Promise.resolve(fn(el, ctx, ev)).catch((e) => toast(e.message, 'err'));
});
document.addEventListener('input', (ev) => {
  const form = ev.target.closest('form[data-live]');
  if (!form) return;
  handler(form.dataset.live)?.(form, ctx, ev);
});
document.addEventListener('submit', (ev) => ev.preventDefault());
window.addEventListener('hashchange', () => { parseRuta(); cerrarModal(); render(); window.scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (fechaLocal() !== ctx.hoy) recargar();
  verificarVersion();
});

// ── Actualización (experiencia-webapps-pwa §5, simplificado) ──
async function verificarVersion(manual = false) {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const { version, cambios } = await r.json();
    ctx.publicada = version;
    document.getElementById('ver').textContent = `v${APP_VERSION}`;
    if (version !== APP_VERSION) mostrarBannerUpdate(version, cambios);
    else if (manual) toast(`Estás en la última versión (${APP_VERSION})`);
  } catch {
    document.getElementById('ver').textContent = `v${APP_VERSION}`;
    if (manual) toast('Sin conexión: no se pudo verificar', 'err');
  }
}

function mostrarBannerUpdate(version, cambios) {
  if (document.getElementById('banner-update')) return;
  const b = document.createElement('div');
  b.id = 'banner-update';
  b.className = 'banner info';
  b.innerHTML = `<span>Nueva versión <b>${esc(version)}</b>${cambios ? ` · ${esc(cambios)}` : ''}</span><button class="btn sm" data-a="app-actualizar">Actualizar</button>`;
  document.getElementById('top').after(b);
}

const ARCHIVOS_CORE = ['index.html', 'css/app.css', 'js/app.js', 'sw.js', 'manifest.webmanifest'];

async function aplicarActualizacion() {
  toast('Descargando la versión nueva…');
  try {
    await Promise.all(ARCHIVOS_CORE.map((f) => fetch(f, { cache: 'reload' })));
    const src = await fetch(`js/app.js?t=${Date.now()}`, { cache: 'reload' }).then((r) => r.text());
    const publicada = src.match(/APP_VERSION = '([^']+)'/)?.[1];
    if (publicada === APP_VERSION) {
      toast('Todavía no está lista (GitHub tarda ~10 min). Probá en un rato.', 'err');
      return;
    }
    localStorage.setItem('pep_update', JSON.stringify({ from: APP_VERSION, target: publicada, ts: Date.now() }));
    location.replace(`${location.pathname}?v=${encodeURIComponent(publicada || Date.now())}${location.hash}`);
  } catch (e) { toast('No se pudo actualizar: ' + e.message, 'err'); }
}

function resultadoUpdate() {
  try {
    const f = JSON.parse(localStorage.getItem('pep_update') || 'null');
    localStorage.removeItem('pep_update');
    if (!f || Date.now() - f.ts > 120000) return;
    setTimeout(() => toast(APP_VERSION === f.target ? `Versión ${APP_VERSION} instalada` : `Todavía no se instaló (corre ${APP_VERSION})`, APP_VERSION === f.target ? 'ok' : 'err'), 400);
  } catch { /* localStorage puede fallar en modo privado */ }
}

async function registrarSW() {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost' && !location.search.includes('sw=1')) return;
  try { await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('SW', e); }
}

async function boot() {
  resultadoUpdate();
  tabs();
  parseRuta();
  storage.pedirPersistencia().then((p) => { ctx.persistente = p; });
  await recargar();
  verificarVersion();
  registrarSW();
  window.__pep = ctx; // debug y smoke tests
}

boot().catch((e) => {
  document.getElementById('main').innerHTML = `<div class="card error"><b>No se pudo abrir la base local</b><pre>${esc(e.message)}</pre></div>`;
});
