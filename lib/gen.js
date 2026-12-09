const crypto = require('crypto');
const uid = () => crypto.randomBytes(4).toString('hex');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const STOP = new Set('about after again also because before being between could during each other should their there these those through which while would where using used uses into from have this that with what when will your than then them they been were usually'.split(' '));
const CODE = [
  { topic: 'searching', sig: 'arr, target', fn: 'binary_search', q: 'Write binary_search(arr, target). It returns the index of target in a sorted array, or -1 if it is missing.', tests: [{ in: [[1, 3, 5, 7], 5], out: 2 }, { in: [[1, 3, 5, 7], 4], out: -1 }, { in: [[], 1], out: -1 }] },
  { topic: 'strings', sig: 's', fn: 'reverse_words', q: 'Write reverse_words(s). It returns the words of s in reverse order, joined by single spaces.', tests: [{ in: ['a b c'], out: 'c b a' }, { in: ['hello'], out: 'hello' }] },
  { topic: 'arrays', sig: 'arr', fn: 'sum_even', q: 'Write sum_even(arr). It returns the sum of the even numbers in arr.', tests: [{ in: [[1, 2, 3, 4]], out: 6 }, { in: [[]], out: 0 }, { in: [[7]], out: 0 }] },
];
const mkCode = i => ({ ...JSON.parse(JSON.stringify(CODE[i])), id: uid(), type: 'code', pts: 3 });

// Validates and normalises a question from any source (teacher edits or the LLM).
function clean(q) {
  if (!q || typeof q !== 'object') return null;
  const o = { id: typeof q.id === 'string' && q.id ? q.id.slice(0, 32) : uid(), type: q.type, q: String(q.q || '').slice(0, 1000),
    topic: String(q.topic || 'general').slice(0, 60), pts: Math.min(20, Math.max(1, +q.pts || 1)) };
  if (!o.q) return null;
  if (o.type === 'mcq') {
    if (!Array.isArray(q.opts) || q.opts.length < 2 || q.opts.length > 8) return null;
    o.opts = q.opts.map(x => String(x).slice(0, 300)); o.ans = +q.ans;
    if (!(o.ans >= 0 && o.ans < o.opts.length)) return null;
  } else if (o.type === 'blank') { o.ans = String(q.ans || '').slice(0, 200); if (!o.ans) return null; }
  else if (o.type === 'short') o.kw = (Array.isArray(q.kw) ? q.kw : []).map(x => String(x).toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 10);
  else if (o.type === 'code') {
    if (!/^[A-Za-z_$][\w$]*$/.test(q.fn || '') || !/^[\w$\s,]*$/.test(q.sig || '')) return null;
    o.fn = q.fn; o.sig = q.sig || '';
    if (!Array.isArray(q.tests) || !q.tests.length || q.tests.length > 20 || q.tests.some(t => !t || !Array.isArray(t.in) || !('out' in t))) return null;
    o.tests = q.tests.map(t => ({ in: t.in, out: t.out }));
  } else return null;
  return o;
}

function rules(text, n) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  const S = cleanText.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length >= 12 && s.length < 320);
  const rawWords = (cleanText.match(/[A-Za-z][A-Za-z-]{3,}/g) || []).map(w => w.toLowerCase()).filter(w => !STOP.has(w));
  const W = [...new Set(rawWords)];
  const FALLBACK_D = ['concept', 'process', 'method', 'system', 'structure', 'principle', 'pattern', 'model'];
  const qs = [], seen = new Set();
  const pushQ = q => { if (q && !seen.has(q.q)) { seen.add(q.q); qs.push(q); } };

  const clauses = S.length ? S : (cleanText ? [cleanText.slice(0, 240)] : []);
  if (clauses.length) {
    let pass = 0;
    while (qs.length < n && pass < 8) {
      for (let i = 0; i < clauses.length && qs.length < n; i++) {
        const s = clauses[i];
        const ws = (s.match(/[A-Za-z][A-Za-z-]{3,}/g) || []).filter(w => !STOP.has(w.toLowerCase()));
        if (!ws.length) continue;
        const ranked = [...new Set(ws)].sort((a, b) => b.length - a.length);
        const key = ranked[pass % ranked.length], t = key.toLowerCase();
        const bl = s.replace(key, '_____');
        const pool = [...new Set([...W.filter(w => w !== t), ...FALLBACK_D.filter(w => w !== t)])];
        const d = shuffle(pool).slice(0, 3);
        const kind = (i + pass) % 3;
        if (bl.includes('_____') && s.split(/\s+/).length >= 4 && kind === 1 && d.length > 1) {
          const o = shuffle([t, ...d]);
          pushQ({ id: uid(), type: 'mcq', topic: t, q: 'Which term completes this statement? ' + bl, opts: o, ans: o.indexOf(t), pts: 1 });
        } else if (kind === 2 || s.split(/\s+/).length < 5) {
          const prompts = [
            `In your own words, explain ${t} in the context of: ${s.slice(0, 120)}`,
            `What is the main purpose or key idea of ${t}?`,
            `Give an example that illustrates ${t}.`,
            `Summarize the key concept related to ${t} in: ${s.slice(0, 120)}`,
          ];
          pushQ({ id: uid(), type: 'short', topic: t, q: prompts[(pass + i) % prompts.length], kw: [...new Set(ws.map(w => w.toLowerCase()))].slice(0, 4), pts: 2 });
        } else if (bl.includes('_____')) {
          pushQ({ id: uid(), type: 'blank', topic: t, q: 'Fill in the blank: ' + bl, ans: t, pts: 1 });
        }
      }
      pass++;
    }
  }
  const topics = W.length ? W : ['topic'];
  const extraPrompts = [
    t => `Explain the core definition of "${t}".`,
    t => `Why is "${t}" important in practice?`,
    t => `Describe a real-world example involving "${t}".`,
    t => `What is a common mistake or limitation with "${t}"?`,
  ];
  let idx = 0;
  while (qs.length < n && idx < n * 2) {
    const t = topics[idx % topics.length];
    pushQ({ id: uid(), type: 'short', topic: t, q: extraPrompts[idx % extraPrompts.length](t), kw: topics.slice(0, 4), pts: 2 });
    idx++;
  }
  if (/array|search|function|algorithm|code|string/i.test(cleanText) && qs.length < n) {
    pushQ(mkCode(/search/i.test(cleanText) ? 0 : /string|word/i.test(cleanText) ? 1 : 2));
  }
  return qs.slice(0, n);
}

const SYS = `You write assessment questions for teachers. Reply with JSON only, no prose and no markdown fences, in this shape:
{"questions":[...]}
Each question is one of:
{"type":"mcq","q":"...","opts":["...","...","...","..."],"ans":0,"topic":"...","pts":1}   (ans is the 0-based index of the correct option)
{"type":"blank","q":"Sentence with ____ for the missing word","ans":"word","topic":"...","pts":1}
{"type":"short","q":"...","kw":["key idea","key idea","key idea"],"topic":"...","pts":2}
{"type":"code","q":"Write f(x) that ...","fn":"f","sig":"x","tests":[{"in":[arg1],"out":expected}],"topic":"...","pts":3}   (JavaScript, 3 to 5 tests including edge cases)
Rules: create accurate questions from the provided text, notes, or short topic prompt (if given a short topic or prompt, write clear educational questions covering key concepts of that topic), mix the types, make wrong MCQ options plausible, and include code questions only when the material is about programming.`;

function parseQuestions(raw, n) {
  const cleaned = String(raw || '').replace(/```json|```/gi, '').trim();
  const parsed = JSON.parse(cleaned);
  const list = Array.isArray(parsed) ? parsed : parsed.questions;
  const qs = (Array.isArray(list) ? list : []).map(q => clean({ ...q, id: uid() })).filter(Boolean).slice(0, n);
  if (!qs.length) throw new Error('AI returned no valid questions');
  return qs;
}

function resolveAiConfig(customKey) {
  const k = String(customKey || '').trim();
  if (k) {
    if (k.startsWith('gsk_')) return { provider: 'groq', key: k };
    if (k.startsWith('sk-ant-')) return { provider: 'anthropic', key: k };
    return { provider: 'gemini', key: k };
  }
  if (process.env.GEMINI_API_KEY) return { provider: 'gemini', key: process.env.GEMINI_API_KEY.trim() };
  if (process.env.GROQ_API_KEY) return { provider: 'groq', key: process.env.GROQ_API_KEY.trim() };
  if (process.env.ANTHROPIC_API_KEY) return { provider: 'anthropic', key: process.env.ANTHROPIC_API_KEY.trim() };
  return null;
}

async function callGemini(text, n, apiKey) {
  const primary = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const models = primary === 'gemini-flash-latest' ? [primary] : [primary, 'gemini-flash-latest'];
  let lastErr = '';
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYS }] },
        contents: [{ parts: [{ text: `Create exactly ${n} varied assessment questions from this material:\n\n${text.slice(0, 15000)}` }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192, temperature: 0.4 },
      }),
    });
    if (r.ok) {
      const j = await r.json();
      const txt = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      return { questions: parseQuestions(txt, n), provider: 'gemini', model };
    }
    const err = await r.text().catch(() => '');
    lastErr = `Gemini request failed (${r.status}): ${err.slice(0, 180)}`;
    if (r.status !== 503 && r.status !== 429) break;
  }
  throw new Error(lastErr);
}

async function callGroq(text, n, apiKey) {
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      max_tokens: 8192,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYS },
        { role: 'user', content: `Create exactly ${n} varied assessment questions from this material:\n\n${text.slice(0, 15000)}` },
      ],
    }),
  });
  if (!r.ok) throw new Error(`Groq request failed (${r.status})`);
  const j = await r.json();
  const txt = j.choices?.[0]?.message?.content || '';
  return { questions: parseQuestions(txt, n), provider: 'groq', model };
}

async function callAnthropic(text, n, apiKey) {
  const model = process.env.LLM_MODEL || 'claude-sonnet-5-5';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 8192,
      system: SYS,
      messages: [{ role: 'user', content: `Create exactly ${n} varied assessment questions from this material:\n\n${text.slice(0, 15000)}` }],
    }),
  });
  if (!r.ok) throw new Error(`Anthropic request failed (${r.status})`);
  const j = await r.json();
  const txt = (j.content || []).map(c => c.text || '').join('');
  return { questions: parseQuestions(txt, n), provider: 'anthropic', model };
}

async function llm(text, n, cfg) {
  if (cfg.provider === 'gemini') return callGemini(text, n, cfg.key);
  if (cfg.provider === 'groq') return callGroq(text, n, cfg.key);
  return callAnthropic(text, n, cfg.key);
}

const cache = new Map();
async function generate(text, n, opts = {}) {
  const cfg = opts.allowAi === false && !opts.apiKey ? null : resolveAiConfig(opts.apiKey);
  const k = crypto.createHash('sha1').update((cfg ? cfg.provider : 'rules') + '|' + n + '|' + text).digest('hex');
  if (!opts.apiKey && cache.has(k)) return cache.get(k);
  let out, aiError = null;
  if (cfg) {
    try {
      const res = await llm(text, n, cfg);
      out = { questions: res.questions, source: 'ai', provider: res.provider, model: res.model };
    } catch (e) {
      aiError = e.message;
      console.warn('LLM failed, using rule-based generator:', e.message);
    }
  }
  if (!out) out = { questions: rules(text, n).map(clean).filter(Boolean), source: 'rules', ...(aiError ? { aiError } : {}) };
  if (!opts.apiKey) {
    if (cache.size > 200) cache.clear();
    cache.set(k, out);
  }
  return out;
}
module.exports = { generate, clean, uid, hasServerAi: () => !!resolveAiConfig() };
