const { Client } = require('pg');

const candidates = [
  { label: 'windows user, no password', connectionString: `postgresql://${encodeURIComponent(process.env.USERNAME)}@localhost:5432/postgres` },
  { label: 'postgres no password', connectionString: 'postgresql://postgres@localhost:5432/postgres' },
];

(async () => {
  let lastErr = null;
  for (const c of candidates) {
    const client = new Client({ connectionString: c.connectionString });
    try {
      await client.connect();
      console.log('connected via', c.label);
      const r = await client.query("SELECT 1 FROM pg_database WHERE datname = 'codepules'");
      if (!r.rowCount) {
        await client.query('CREATE DATABASE codepules');
        console.log('created codepules');
      } else {
        console.log('codepules already exists');
      }
      const who = await client.query('SELECT current_user');
      console.log('user', who.rows[0].current_user);
      await client.end();
      process.stdout.write('DATABASE_URL_USER=' + who.rows[0].current_user + '\n');
      process.exit(0);
    } catch (e) {
      lastErr = e;
      console.error('fail', c.label, e.message);
      try { await client.end(); } catch (_) {}
    }
  }
  console.error('CONNECT_FAIL', lastErr && lastErr.message);
  process.exit(1);
})();
