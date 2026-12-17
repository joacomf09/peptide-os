// ui.js — helpers de UI compartidos (sin lógica de dominio).
import { VIAS } from './engine.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const dot = (color) => `<span class="dot" style="background:${esc(color)}"></span>`;
export const badge = (txt, tono = '') => `<span class="badge ${tono}">${esc(txt)}</span>`;
export const viaLabel = (v) => VIAS[v]?.label ?? v;

export function fechaCorta(yyyyMmDd) {
  if (!yyyyMmDd) return '—';
  const [y, m, d] = yyyyMmDd.slice(0, 10).split('-');
  return `${d}/${m}/${y.slice(2)}`;
}
export function fechaHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fechaCorta(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Input decimal compatible con teclado español de iOS (coma).
export const numInput = (name, value = '', attrs = '') =>
  `<input name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" ${attrs}>`;

export function formObj(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) {
    if (k in o) o[k] = [].concat(o[k], v); else o[k] = v;
  }
  return o;
}

let toastTimer;
export function toast(msg, tono = 'ok') {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.className = `toast show ${tono}`;
  t.textContent = msg;
  clearTimeout(toastTimer);
  // Se elimina del DOM al ocultarse: en iOS el toast "oculto" a veces quedaba pintado como un
  // recuadro verde vacío (bug v0.2.6).
  toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
}

// Hoja modal montada en body, fuera del contenedor que se redibuja. Al cerrarla, el foco vuelve
// al control que la abrió (ficha p. 11).
let origenFoco = null;
export function modal(html, { onInput } = {}) {
  const abierta = document.getElementById('modal');
  if (!abierta) origenFoco = document.activeElement;
  abierta?.remove();
  const m = document.createElement('div');
  m.id = 'modal';
  m.innerHTML = `<div class="modal-bg" data-a="cerrar-modal"></div><div class="modal-box" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  document.body.appendChild(m);
  document.body.classList.add('modal-open');
  if (onInput) m.addEventListener('input', onInput);
  const box = m.querySelector('.modal-box');
  const h = box.querySelector('h2');
  if (h) { h.id = 'modal-tit'; box.setAttribute('aria-labelledby', 'modal-tit'); }
  box.focus({ preventScroll: true });
  return box;
}
export function cerrarModal() {
  const m = document.getElementById('modal');
  if (!m) return;
  m.remove();
  document.body.classList.remove('modal-open');
  if (origenFoco && document.contains(origenFoco)) origenFoco.focus({ preventScroll: true });
  origenFoco = null;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal(); });

// ── Piezas visuales del rediseño ─────────────────────────────
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// "16 dic" / "16 dic 2026"
export function fechaDM(f, conAnio = false) {
  if (!f) return '—';
  const [y, m, d] = f.slice(0, 10).split('-').map(Number);
  return `${d} ${MESES_C[m - 1]}${conAnio ? ` ${y}` : ''}`;
}

// Fila estándar: título + etiqueta a la derecha, segunda línea de apoyo. Si lleva href o data-a
// es un control (enlace o botón); si no, es estática.
export function item({ t, r = '', rCls = '', l2 = '', href, a, data = {}, extra = '', cls = '', aria = '' }) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const inner = `<span class="l1"><span class="t">${t}</span>${r ? `<span class="r ${rCls}">${r}</span>` : ''}</span>${l2 ? `<span class="l2">${l2}</span>` : ''}${extra}`;
  const lab = aria ? ` aria-label="${esc(aria)}"` : '';
  if (href) return `<a class="item ${cls}" href="${href}"${attrs}${lab}>${inner}</a>`;
  if (a) return `<button class="item ${cls}" data-a="${a}"${attrs}${lab}>${inner}</button>`;
  return `<div class="item static ${cls}">${inner}</div>`;
}

export const barra = (pct, tono = '') => `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct * 100)}"><i class="${tono}" style="width:${Math.max(0, Math.min(100, pct * 100))}%"></i></div>`;

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// Equivalentes SVG de los símbolos de sistema que pide la ficha (clock, calendar, list.bullet, shippingbox, chart.bar).
export const ICONOS = {
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  calendar: svg('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  list: svg('<circle cx="12" cy="6.5" r="2.3"/><circle cx="7" cy="15.5" r="2.3"/><circle cx="17" cy="15.5" r="2.3"/>'),
  box: svg('<rect x="7" y="7" width="10" height="14" rx="2"/><path d="M9 3h6v4H9z"/>'),
  chart: svg('<path d="M5 20v-5M10 20V9M15 20v-8M20 20V4"/>'),
};

// Comparte o descarga un archivo (share sheet en iPhone → Archivos / iCloud).
export async function compartirArchivo(nombre, contenido, mime) {
  const blob = new Blob([contenido], { type: mime });
  const file = new File([blob], nombre, { type: mime });
  if (mime === 'application/json' && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombre }); return 'share'; }
    catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'download';
}

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}
