import { server } from './server.js';
import { Fault } from './domain.js';
process.umask(0o077);
try {
  const app = await server(process.env);
  await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST || '127.0.0.1' });
  console.info('Ruler Ledger ready.');
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
} catch (e) {
  console.error(
    'Ledger startup failed:',
    e instanceof Fault ? e.message : 'Check configuration, permissions and Actual connectivity.',
  );
  process.exit(1);
}
