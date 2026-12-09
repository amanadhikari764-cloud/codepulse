require('dotenv').config();
const express = require('express'), http = require('http'), crypto = require('crypto'), path = require('path');
const { WebSocketServer } = require('ws'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const db = require('./lib/db'), { generate, clean, uid, hasServerAi } = require('./lib/gen'), { grade, review } = require('./lib/grader'), { run } = require('./lib/runner');

const SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET !== 'change-me' ? process.env.JWT_SECRET
  : (console.warn('JWT_SECRET is not set: using a random one, teacher logins reset on every restart.'), crypto.randomBytes(32).toString('hex'));
const FREE_AI_LIMIT = Math.max(0, +process.env.FREE_AI_LIMIT || 3);
const MAX_GEN_PROMPTS = Math.max(1, +process.env.MAX_GEN_PROMPTS || 10);
const MIN_QS = 5, MAX_QS = 40;
const formatLimits = row => {
  const aiUsed = Number(row?.ai_used || 0), genUsed = Number(row?.gen_used || 0);
  return {
    freeAiUsed: aiUsed,
    freeAiLimit: FREE_AI_LIMIT,
    freeAiRemaining: Math.max(0, FREE_AI_LIMIT - aiUsed),
    genUsed,
    maxGenPrompts: MAX_GEN_PROMPTS,
    genRemaining: Math.max(0, MAX_GEN_PROMPTS - genUsed),
    serverAiConfigured: hasServerAi(),
  };
};
const app = express(), server = http.createServer(app);
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
let dbReady;
const ensureDb = () => (dbReady ||= db.init().catch(e => { dbReady = null; throw e; }));
app.use('/api', (req, res, next) => req.path === '/health' ? next() : ensureDb().then(() => next()).catch(next));

const wrap = f => (req, res) => Promise.resolve(f(req, res)).catch(e => { console.error(e); res.status(500).json({ error: 'Something went wrong on the server.' }); });
const auth = (req, res, next) => { try { req.t = jwt.verify((req.headers.authorization || '').slice(7), SECRET); next(); } catch (e) { res.status(401).json({ error: 'Please sign in.' }); } };
const hits = new Map();
const limited = (k, n, ms) => { const now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); a.push(now); hits.set(k, a); return a.length > n; };
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();

// ---------- WebSocket rooms: teachers get "update", students get "closed" ----------
const wss = new WebSocketServer({ server, path: '/ws' }), rooms = new Map();
wss.on('connection', async (ws, req) => {
  const u = new URL(req.url, 'http://x'), code = u.searchParams.get('code'), tok = u.searchParams.get('token');
  let role = 's';
  try {
    if (tok) {
      const t = jwt.verify(tok, SECRET), r = await db.q('select 1 from sessions where code=$1 and teacher_id=$2', [code, t.id]);
      if (!r.rowCount) return ws.close(); role = 't';
    }
  } catch (e) { return ws.close(); }
  if (!/^\d{6}$/.test(code || '')) return ws.close();
  const c = { ws, role }; (rooms.get(code) || rooms.set(code, new Set()).get(code)).add(c);
  ws.isAlive = true; ws.on('pong', () => ws.isAlive = true);
  ws.on('close', () => rooms.get(code)?.delete(c));
});
setInterval(() => wss.clients.forEach(w => { if (!w.isAlive) return w.terminate(); w.isAlive = false; w.ping(); }), 30000).unref();
const cast = (code, msg, role) => rooms.get(code)?.forEach(c => (!role || c.role === role) && c.ws.readyState === 1 && c.ws.send(JSON.stringify(msg)));

// ---------- helpers ----------
const pubQ = q => ({ id: q.id, type: q.type, q: q.q, pts: q.pts, ...(q.opts ? { opts: q.opts } : {}), ...(q.type === 'code' ? { fn: q.fn, sig: q.sig } : {}) });
const subOut = (r, withReview = true) => ({ id: r.id, code: r.code, name: r.name, answers: r.answers, events: r.events, qi: r.qi, started: +r.started,
  ended: r.ended == null ? null : +r.ended, status: r.status, qids: r.qids, res: r.res, pct: r.pct, practice: r.practice, ...(withReview ? { review: r.review } : {}) });
const getSub = async id => /^[0-9a-f]{18}$/.test(id) ? (await db.q('select * from subs where id=$1', [id])).rows[0] : null;
const getSess = async code => (await db.q('select * from sessions where code=$1', [code])).rows[0];
const studentView = (sub, s) => ({ sub: subOut(sub), now: Date.now(),
  session: { code: s.code, title: s.title, dur: s.dur, open: s.open, questions: s.questions.filter(q => sub.qids.includes(q.id)).map(pubQ) } });

// ---------- teacher auth ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), pw = String(req.body.password || '');
  if (!/^\S+@\S+\.\S+$/.test(email) || pw.length < 8) return res.status(400).json({ error: 'Use a valid email and a password of 8+ characters.' });
  try {
    const r = await db.q('insert into teachers(email,pass_hash) values($1,$2) returning id', [email, await bcrypt.hash(pw, 10)]);
    res.json({ token: jwt.sign({ id: r.rows[0].id, email }, SECRET, { expiresIn: '7d' }) });
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'That email already has an account. Sign in instead.' }); throw e; }
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  if (limited('l' + req.ip, 10, 60000)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
  const email = String(req.body.email || '').trim().toLowerCase(), t = (await db.q('select * from teachers where email=$1', [email])).rows[0];
  if (!t || !(await bcrypt.compare(String(req.body.password || ''), t.pass_hash))) return res.status(401).json({ error: 'Wrong email or password.' });
  res.json({ token: jwt.sign({ id: t.id, email }, SECRET, { expiresIn: '7d' }) });
}));

// ---------- teacher: generate, sessions, monitoring ----------
app.get('/api/limits', auth, wrap(async (req, res) => {
  const r = await db.q('select ai_used, gen_used from teachers where id=$1', [req.t.id]);
  if (!r.rowCount) return res.status(401).json({ error: 'Please sign in.' });
  res.json({ limits: formatLimits(r.rows[0]) });
}));
app.post('/api/generate', auth, wrap(async (req, res) => {
  const text = String(req.body.text || ''), n = Math.round(Number(req.body.n));
  if (!Number.isFinite(n) || n < MIN_QS || n > MAX_QS) return res.status(400).json({ error: `Choose between ${MIN_QS} and ${MAX_QS} questions.` });
  if (text.trim().length < 10) return res.status(400).json({ error: 'Enter at least 10 characters of text or a topic.' });
  const tr = await db.q('select ai_used, gen_used from teachers where id=$1', [req.t.id]);
  if (!tr.rowCount) return res.status(401).json({ error: 'Please sign in.' });
  const cur = tr.rows[0], curLimits = formatLimits(cur);
  if (curLimits.genRemaining <= 0) return res.status(429).json({ error: `Generation limit reached (${MAX_GEN_PROMPTS} of ${MAX_GEN_PROMPTS} prompts used).`, limits: curLimits });
  const customKey = String(req.body.apiKey || '').trim();
  const allowServerAi = curLimits.freeAiRemaining > 0;
  const out = await generate(text, n, { apiKey: customKey || undefined, allowAi: Boolean(customKey) || allowServerAi });
  if (!out.questions.length) return res.status(422).json({ error: 'No usable sentences found. Try longer prose.' });
  const usedServerAi = out.source === 'ai' && !customKey;
  const upd = await db.q(
    'update teachers set gen_used = coalesce(gen_used, 0) + 1, ai_used = coalesce(ai_used, 0) + $2 where id=$1 returning ai_used, gen_used',
    [req.t.id, usedServerAi ? 1 : 0]
  );
  let note = '';
  if (!customKey && !allowServerAi && hasServerAi()) {
    note = `Free AI limit reached (0 of ${FREE_AI_LIMIT} remaining) — used built-in rule-based generator. Add your own API key to use AI mode.`;
  } else if (out.aiError) {
    note = 'AI request failed, fell back to built-in rule-based generator.';
  }
  res.json({ ...out, ...(note ? { note } : {}), limits: formatLimits(upd.rows[0]) });
}));
app.post('/api/sessions', auth, wrap(async (req, res) => {
  const seen = new Set(), title = String(req.body.title || 'Untitled assessment').slice(0, 120), dur = Math.min(600, Math.max(1, +req.body.dur || 20));
  const qs = (Array.isArray(req.body.questions) ? req.body.questions : []).map(clean).filter(Boolean).map(q => { if (seen.has(q.id)) q.id = uid(); seen.add(q.id); return q; });
  if (!qs.length) return res.status(400).json({ error: 'Add at least one valid question.' });
  for (let i = 0; i < 8; i++) {
    const code = String(100000 + crypto.randomInt(900000));
    try { await db.q('insert into sessions(code,teacher_id,title,questions,dur) values($1,$2,$3,$4,$5)', [code, req.t.id, title, JSON.stringify(qs), dur]); return res.json({ code }); }
    catch (e) { if (e.code !== '23505') throw e; }
  }
  res.status(500).json({ error: 'Could not allocate a join code. Try again.' });
}));
app.get('/api/sessions', auth, wrap(async (req, res) => res.json({ sessions: (await db.q(
  'select code,title,questions,dur,open,created from sessions where teacher_id=$1 order by created desc', [req.t.id])).rows })));
app.patch('/api/sessions/:code', auth, wrap(async (req, res) => {
  const r = await db.q('update sessions set open=$3 where code=$1 and teacher_id=$2 returning open', [req.params.code, req.t.id, !!req.body.open]);
  if (!r.rowCount) return res.status(404).json({ error: 'Session not found.' });
  if (!r.rows[0].open) cast(req.params.code, { type: 'closed' }, 's');
  res.json({ open: r.rows[0].open });
}));
app.get('/api/sessions/:code/subs', auth, wrap(async (req, res) => {
  if (!(await db.q('select 1 from sessions where code=$1 and teacher_id=$2', [req.params.code, req.t.id])).rowCount) return res.status(404).json({ error: 'Session not found.' });
  res.json({ subs: (await db.q('select * from subs where code=$1 and not practice order by started', [req.params.code])).rows.map(r => subOut(r, false)) });
}));

// ---------- student ----------
app.post('/api/join', wrap(async (req, res) => {
  const code = String(req.body.code || ''), name = String(req.body.name || '').trim().slice(0, 60);
  if (!/^\d{6}$/.test(code) || !name) return res.status(400).json({ error: 'Enter your name and the 6-digit code.' });
  if (limited('j' + req.ip, 40, 60000)) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
  const s = await getSess(code); if (!s) return res.status(404).json({ error: 'No session with that code. Check it with your teacher.' });
  let sub = (await db.q('select * from subs where code=$1 and lower(name)=lower($2) and not practice', [code, name])).rows[0];
  if (!sub) {
    if (!s.open) return res.status(403).json({ error: 'This session is closed.' });
    sub = (await db.q('insert into subs(id,code,name,started,qids,answers,events) values($1,$2,$3,$4,$5,$6,$7) returning *',
      [crypto.randomBytes(9).toString('hex'), code, name, Date.now(), JSON.stringify(s.questions.map(q => q.id)), '{}', '[]'])).rows[0];
    cast(code, { type: 'update' }, 't');
  }
  res.json(studentView(sub, s));
}));
app.get('/api/subs/:id', wrap(async (req, res) => {
  const sub = await getSub(req.params.id); if (!sub) return res.status(404).json({ error: 'Attempt not found.' });
  res.json(studentView(sub, await getSess(sub.code)));
}));
app.put('/api/subs/:id', wrap(async (req, res) => {
  const sub = await getSub(req.params.id); if (!sub) return res.status(404).json({ error: 'Attempt not found.' });
  if (sub.status !== 'live') return res.status(409).json({ error: 'Already submitted.' });
  const s = await getSess(sub.code);
  if (!sub.practice && Date.now() > +sub.started + s.dur * 60000 + 10000) return res.status(409).json({ error: 'Time is up.' });
  const a = req.body.answers && typeof req.body.answers === 'object' ? Object.fromEntries(Object.entries(req.body.answers)
    .filter(([k]) => sub.qids.includes(k)).map(([k, v]) => [k, String(v).slice(0, 20000)])) : sub.answers;
  await db.q('update subs set answers=$2,qi=$3 where id=$1', [sub.id, JSON.stringify(a), Math.max(0, +req.body.qi || 0)]);
  if (!sub.practice) cast(sub.code, { type: 'update' }, 't');
  res.json({ ok: true, now: Date.now() });
}));
const KINDS = ['tab', 'paste', 'copy', 'fs', 'burst'];
app.post('/api/subs/:id/event', wrap(async (req, res) => {
  const sub = await getSub(req.params.id), k = req.body.k;
  if (!sub || sub.status !== 'live' || sub.practice || !KINDS.includes(k)) return res.status(400).json({ error: 'Ignored.' });
  await db.q('update subs set events=$2 where id=$1', [sub.id, JSON.stringify([...(sub.events || []), { t: Date.now(), k }])]);
  cast(sub.code, { type: 'update' }, 't'); res.json({ ok: true });
}));
app.post('/api/subs/:id/run', wrap(async (req, res) => {
  const sub = await getSub(req.params.id); if (!sub || sub.status !== 'live') return res.status(400).json({ error: 'This attempt is not active.' });
  if (limited('r' + sub.id, 30, 60000)) return res.status(429).json({ error: 'Slow down: too many test runs.' });
  const q = (await getSess(sub.code)).questions.find(x => x.id === req.body.qid && x.type === 'code' && sub.qids.includes(x.id));
  if (!q) return res.status(404).json({ error: 'Coding question not found.' });
  try { res.json({ results: await run(q, String(req.body.code || '').slice(0, 20000)) }); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.post('/api/subs/:id/submit', wrap(async (req, res) => {
  let sub = await getSub(req.params.id); if (!sub) return res.status(404).json({ error: 'Attempt not found.' });
  if (sub.status !== 'done') {
    const qs = (await getSess(sub.code)).questions.filter(q => sub.qids.includes(q.id)), g = await grade(qs, sub.answers);
    sub = (await db.q('update subs set status=$2,ended=$3,res=$4,tests=$5,pct=$6,review=$7 where id=$1 and status=$8 returning *',
      [sub.id, 'done', Date.now(), JSON.stringify(g.res), JSON.stringify(g.tests), g.pct, JSON.stringify(review(qs, sub.answers, g.res, g.tests)), 'live'])).rows[0] || await getSub(req.params.id);
    if (!sub.practice) cast(sub.code, { type: 'update' }, 't');
  }
  res.json({ sub: subOut(sub) });
}));
app.post('/api/subs/:id/practice', wrap(async (req, res) => {
  const sub = await getSub(req.params.id); if (!sub || sub.status !== 'done') return res.status(400).json({ error: 'Finish the exam first.' });
  const missed = sub.qids.filter(id => (sub.res[id] ?? 0) < 1); if (!missed.length) return res.status(400).json({ error: 'You answered everything correctly.' });
  const p = (await db.q('insert into subs(id,code,name,started,qids,practice,answers,events) values($1,$2,$3,$4,$5,true,$6,$7) returning *',
    [crypto.randomBytes(9).toString('hex'), sub.code, sub.name, Date.now(), JSON.stringify(missed), '{}', '[]'])).rows[0];
  res.json(studentView(p, await getSess(sub.code)));
}));
app.get('/api/history', wrap(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').filter(x => /^[0-9a-f]{18}$/.test(x)).slice(0, 100); if (!ids.length) return res.json({ items: [] });
  res.json({ items: (await db.q(`select s.id,s.code,s.started,s.status,s.pct,s.practice,t.title from subs s join sessions t on t.code=s.code where s.id in (${ids.map((_, i) => '$' + (i + 1)).join(',')}) order by s.started desc`, ids)).rows.map(r => ({ ...r, started: +r.started })) });
}));
app.get('/api/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
if (require.main === module && !process.env.VERCEL) {
  ensureDb().then(() => server.listen(PORT, () => console.log(`CodePules running at http://localhost:${PORT}`)))
    .catch(e => { console.error('Could not connect to PostgreSQL. Check DATABASE_URL in .env.\n', e.message); process.exit(1); });
}
module.exports = { app, server, wss, ensureDb, db };
