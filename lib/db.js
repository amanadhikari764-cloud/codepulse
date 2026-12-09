const fs = require('fs');
const path = require('path');

const schema = `
create table if not exists teachers(
  id serial primary key, email text unique not null, pass_hash text not null,
  ai_used int default 0, gen_used int default 0, created timestamptz default now());
alter table teachers add column if not exists ai_used int default 0;
alter table teachers add column if not exists gen_used int default 0;
create table if not exists sessions(
  code text primary key, teacher_id int references teachers(id) on delete cascade, title text not null,
  questions jsonb not null, dur int not null, open boolean default true, created timestamptz default now());
create table if not exists subs(
  id text primary key, code text references sessions(code) on delete cascade, name text not null,
  answers jsonb default '{}', events jsonb default '[]', qi int default 0, started bigint not null, ended bigint,
  status text default 'live', qids jsonb default '[]', res jsonb, tests jsonb, pct real,
  practice boolean default false, review jsonb);
create index if not exists subs_code on subs(code);
create unique index if not exists subs_uniq on subs(code, lower(name)) where not practice;`;

const usePglite = process.env.USE_PGLITE === 'true' || (!process.env.NETLIFY_DB_URL && !process.env.DATABASE_URL);

if (usePglite) {
  const { PGlite } = require('@electric-sql/pglite');
  const dir = path.resolve(process.env.PGLITE_DIR || path.join(__dirname, '..', 'data', 'pglite'));
  fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  module.exports = {
    async q(t, p) {
      await pg.waitReady;
      const r = await pg.query(t, p);
      if (r.rowCount == null) r.rowCount = r.affectedRows ?? r.rows.length;
      return r;
    },
    async init() {
      await pg.waitReady;
      await pg.exec(schema);
    },
    end: () => pg.close(),
    pool: pg,
  };
} else {
  const { Pool } = require('pg');
  const connectionString = process.env.NETLIFY_DB_URL || process.env.DATABASE_URL;
  const isNetlifyDb = Boolean(process.env.NETLIFY_DB_URL);
  const useSsl = !isNetlifyDb && (process.env.PGSSL === 'true' || (process.env.NODE_ENV === 'production' && process.env.PGSSL !== 'false'));
  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', err => console.error('PG pool error:', err.message));
  module.exports = {
    q: (t, p) => pool.query(t, p),
    init: () => (isNetlifyDb ? pool.query('select 1') : pool.query(schema)),
    end: () => pool.end(),
    pool,
  };
}
