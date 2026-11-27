// Mini framework de tests sin dependencias. Corre igual en Node y en el navegador.
export const tests = [];
export const test = (name, fn) => tests.push({ name, fn });

export class AssertionError extends Error {}
const fail = (msg) => { throw new AssertionError(msg); };

export const eq = (a, b, msg = '') => { if (a !== b) fail(`${msg} esperado ${JSON.stringify(b)}, obtuvo ${JSON.stringify(a)}`); };
export const near = (a, b, msg = '', tol = 1e-9) => {
  if (typeof a !== 'number' || !Number.isFinite(a) || Math.abs(a - b) > tol * Math.max(1, Math.abs(b))) fail(`${msg} esperado ≈${b}, obtuvo ${a}`);
};
export const truthy = (x, msg = '') => { if (!x) fail(`${msg} esperado verdadero, obtuvo ${JSON.stringify(x)}`); };
export const throws = (fn, msg = '') => { try { fn(); } catch { return; } fail(`${msg} esperaba un error`); };
export const okv = (r, msg = '') => { if (!r || r.ok !== true) fail(`${msg} esperado ok, obtuvo ${JSON.stringify(r)}`); return r.value; };
export const isErr = (r, msg = '') => { if (!r || r.ok !== false || !r.error) fail(`${msg} esperado error, obtuvo ${JSON.stringify(r)}`); };

export async function run(onResult = () => {}) {
  let pass = 0, failCount = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; onResult({ name: t.name, ok: true }); }
    catch (e) { failCount++; onResult({ name: t.name, ok: false, error: e.message }); }
  }
  return { pass, fail: failCount, total: tests.length };
}
