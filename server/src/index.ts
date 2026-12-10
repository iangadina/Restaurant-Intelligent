import { createApp } from './app';
import { config, assertSecurityConfig } from './config/env';
import { connectDatabase, disconnectDatabase } from './lib/db';
import { ensureSeeded } from './data/seed';

async function main(): Promise<void> {
  assertSecurityConfig();

  await connectDatabase();

  if (config.seedOnStart) {
    const seeded = await ensureSeeded();
    console.log(seeded ? '[seed] demo workspace created' : '[seed] existing workspace kept');
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[api] Restaurant Intelligence listening on http://localhost:${config.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[api] received ${signal}, shutting down`);
    server.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[api] failed to start', error);
  process.exit(1);
});
