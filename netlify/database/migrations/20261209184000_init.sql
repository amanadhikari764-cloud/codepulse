CREATE TABLE IF NOT EXISTS teachers (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  ai_used INT DEFAULT 0,
  gen_used INT DEFAULT 0,
  created TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  code TEXT PRIMARY KEY,
  teacher_id INT REFERENCES teachers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  questions JSONB NOT NULL,
  dur INT NOT NULL,
  open BOOLEAN DEFAULT TRUE,
  created TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subs (
  id TEXT PRIMARY KEY,
  code TEXT REFERENCES sessions(code) ON DELETE CASCADE,
  name TEXT NOT NULL,
  answers JSONB DEFAULT '{}',
  events JSONB DEFAULT '[]',
  qi INT DEFAULT 0,
  started BIGINT NOT NULL,
  ended BIGINT,
  status TEXT DEFAULT 'live',
  qids JSONB DEFAULT '[]',
  res JSONB,
  tests JSONB,
  pct REAL,
  practice BOOLEAN DEFAULT FALSE,
  review JSONB
);

CREATE INDEX IF NOT EXISTS subs_code ON subs(code);
CREATE UNIQUE INDEX IF NOT EXISTS subs_uniq ON subs(code, lower(name)) WHERE NOT practice;
