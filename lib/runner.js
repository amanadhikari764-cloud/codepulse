// Runs student JavaScript against test cases in an isolated worker thread with an empty
// environment, memory limits and hard time limits. For stronger isolation (and other
// languages) plug Judge0 into `run` below.
const { Worker } = require('worker_threads');
const SRC = `
const { parentPort: p, workerData: d } = require('worker_threads'), vm = require('vm');
const out = [];
try {
  const ctx = vm.createContext(Object.create(null));
  vm.runInContext(d.code, ctx, { timeout: 1500 });
  for (const t of d.tests) {
    try {
      ctx.__a = JSON.stringify(t.in);
      const r = vm.runInContext('JSON.stringify(' + d.fn + '(...JSON.parse(__a)))', ctx, { timeout: 1500 });
      out.push(r === JSON.stringify(t.out));
    } catch (e) { out.push(false); }
  }
} catch (e) { d.tests.forEach(() => out.push(false)); }
p.postMessage(out);`;

function runJs(fn, code, tests) {
  return new Promise(res => {
    const fail = () => res(tests.map(() => false));
    let w;
    try {
      w = new Worker(SRC, { eval: true, env: {}, workerData: { fn, code, tests },
        resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 } });
    } catch (e) { return fail(); }
    const to = setTimeout(() => { w.terminate(); fail(); }, tests.length * 1600 + 1500);
    w.once('message', r => { clearTimeout(to); w.terminate(); res(r); });
    w.once('error', () => { clearTimeout(to); fail(); });
  });
}

// Extension point: add Judge0 here for Python, C++ and Java.
async function run(q, code) {
  const lang = q.lang || 'javascript';
  if (lang !== 'javascript') throw new Error('Language not enabled yet');
  return runJs(q.fn, String(code), q.tests);
}
module.exports = { run };
