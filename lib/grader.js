const { run } = require('./runner');

async function grade(qs, a) {
  let got = 0, max = 0;
  const res = {}, tests = {};
  for (const q of qs) {
    const v = String(a[q.id] ?? ''), k = q.kw || [];
    let p = 0;
    if (q.type === 'mcq') p = v === q.opts[q.ans] ? 1 : 0;
    else if (q.type === 'blank') p = v.trim().toLowerCase() === String(q.ans).trim().toLowerCase() ? 1 : 0;
    else if (q.type === 'short') p = k.length ? Math.min(1, k.filter(w => v.toLowerCase().includes(w)).length / Math.ceil(k.length * 0.6)) : 0;
    else { const r = await run(q, v); tests[q.id] = r; p = r.filter(Boolean).length / r.length; }
    res[q.id] = p; got += p * q.pts; max += q.pts;
  }
  return { res, tests, pct: max ? got / max * 100 : 0 };
}

const key = q => q.type === 'mcq' ? 'Correct answer: ' + q.opts[q.ans] : q.type === 'blank' ? 'Correct answer: ' + q.ans
  : q.type === 'short' ? 'Key ideas: ' + (q.kw || []).join(', ') : q.tests.length + ' test cases checked';

function hint(q, v, t) {
  if (q.type === 'mcq') return `Narrow it down: which options really relate to “${q.topic}”? You chose “${v || 'nothing'}”. Re-read what the statement is describing.`;
  if (q.type === 'blank') return `It is a single word of ${String(q.ans).length} letters starting with “${String(q.ans)[0] || '?'}”.`;
  if (q.type === 'short') { const m = (q.kw || []).filter(w => !v.toLowerCase().includes(w)); return `Your answer covered ${(q.kw || []).length - m.length} of ${(q.kw || []).length} key ideas. Try to include terms starting with ${m.map(w => '“' + w[0] + '”').join(', ')}.`; }
  return `${(t || []).filter(x => !x).length} of ${q.tests.length} tests failed. Check empty input and the boundaries of your loop.`;
}

const review = (qs, a, res, tests) => qs.map(q => {
  const v = String(a[q.id] ?? ''), p = res[q.id] ?? 0;
  return { id: q.id, type: q.type, q: q.q, p, answer: v, key: key(q), hint: p < 1 ? hint(q, v, tests[q.id]) : null };
});
module.exports = { grade, review };
