require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');

const PORT = Number(process.env.PGPORT || 5433);
const dir = path.resolve(process.env.PGLITE_DIR || path.join(__dirname, '..', 'data', 'pglite'));
fs.mkdirSync(dir, { recursive: true });

(async () => {
  const db = new PGlite(dir);
  await db.waitReady;
  const server = new PGLiteSocketServer({ db, port: PORT, host: '127.0.0.1', maxConnections: 20 });
  await server.start();
  console.log(`PGlite gateway on 127.0.0.1:${PORT}`);
})().catch(e => { console.error(e); process.exit(1); });
