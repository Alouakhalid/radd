import { runTests } from '../public/engine.mjs';
const r = await runTests();
console.log('| id | kind | expected | actual | result | note |');
console.log('|---|---|---|---|---|---|');
for (const t of r.results) console.log(`| ${t.id} | ${t.kind} | ${t.expect} | ${t.actual} | ${t.pass ? 'PASS' : 'FAIL'} | ${t.note} |`);
console.log(`\n${r.passed}/${r.total} passed, ${r.failure_oriented} failure-oriented`);
process.exit(r.failed ? 1 : 0);
