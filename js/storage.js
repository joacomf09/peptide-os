// storage.js — IndexedDB. Un store `events` (keyPath seq, autoincrement) con índice único por id.
// Solo append: no hay update ni delete de eventos (salvo `borrarTodo`, usado únicamente
// por el import "reemplazar" y por los tests de export → borrar → import).

import { planImport } from './events.js';

const DB = 'peptide-os';
const STORE = 'events';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const st = db.createObjectStore(STORE, { keyPath: 'seq', autoIncrement: true });
        st.createIndex('id', 'id', { unique: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('transacción abortada')); });

// Agrega eventos en UNA transacción (todo o nada). Devuelve los eventos con su seq.
export async function append(...events) {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const st = tx.objectStore(STORE);
  const out = [];
  for (const ev of events) {
    const { seq, ...sinSeq } = ev;
    const req = st.add(sinSeq);
    req.onsuccess = () => out.push({ ...sinSeq, seq: req.result });
  }
  await done(tx);
  return out;
}

export async function readAll() {
  const db = await open();
  const tx = db.transaction(STORE, 'readonly');
  const req = tx.objectStore(STORE).getAll();
  await done(tx);
  return req.result;
}

export async function borrarTodo() {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
}

export const SCHEMA_EXPORT = 1;

export async function exportEventos(appVersion) {
  const events = await readAll();
  return { app: 'peptide-os', schema: SCHEMA_EXPORT, appVersion, exportedAt: new Date().toISOString(), count: events.length, events };
}

// Paso 1 del import: analiza sin escribir (para mostrar el resumen antes de confirmar).
export async function analizarImport(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (data?.app !== 'peptide-os' || !Array.isArray(data.events)) throw new Error('no es un export de eventos de PEPTIDE OS');
  const existentes = await readAll();
  return planImport(existentes, data.events);
}

// Paso 2: escribe los nuevos (merge por id).
export async function confirmarImport(plan) {
  if (!plan.nuevos.length) return [];
  return append(...plan.nuevos);
}

export async function pedirPersistencia() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
