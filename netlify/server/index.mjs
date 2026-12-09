import { onStart, onShutdown } from "@netlify/server";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { server, wss, ensureDb, db } = require("../../server.js");

onStart(async () => {
  await ensureDb();
});

onShutdown(async ({ drained }) => {
  for (const client of wss.clients) {
    try {
      client.close(1012, "Server restarting");
    } catch {}
  }
  await drained;
  await db.end();
});

export default server;
