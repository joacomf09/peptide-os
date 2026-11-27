// node tools/run-tests.mjs  → corre los mismos tests que tests.html. Exit 1 si falla alguno.
import { run } from '../js/tests/mini.js';
import '../js/tests/calc.test.js';
import '../js/tests/reducer.test.js';
import '../js/tests/plan.test.js';
import '../js/tests/agenda.test.js';

const r = await run(({ name, ok, error }) => console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n    ${error}`}`));
console.log(`\n${r.pass}/${r.total} en verde${r.fail ? ` · ${r.fail} en rojo` : ''}`);
process.exit(r.fail ? 1 : 0);
