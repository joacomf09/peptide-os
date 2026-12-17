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

// Modal montado en body, fuera del contenedor que se redibuja.
export function modal(html, { onInput } = {}) {
  cerrarModal();
  const m = document.createElement('div');
  m.id = 'modal';
  m.innerHTML = `<div class="modal-bg" data-a="cerrar-modal"></div><div class="modal-box">${html}</div>`;
  document.body.appendChild(m);
  document.body.classList.add('modal-open');
  if (onInput) m.addEventListener('input', onInput);
  return m.querySelector('.modal-box');
}
export function cerrarModal() {
  document.getElementById('modal')?.remove();
  document.body.classList.remove('modal-open');
}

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
