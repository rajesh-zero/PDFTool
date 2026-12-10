import { loadEnv } from './config/env.js';
import { createPool, initializeSchema } from './config/database.js';
import { createApp } from './app.js';

async function start() {
  const env = loadEnv();
  const pool = createPool(env.db);

  if (env.autoInitSchema) {
    await initializeSchema(pool, env.db.database);
  }

  const app = createApp({ env, pool });

  const server = app.listen(env.port, () => {
    console.log(`PDF Lite listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start PDF Lite server:', err);
  process.exit(1);
});
