// Development server: Express + Vite (HMR) on one port.
import config from './config.js';
import { createApp } from './app.js';
import { createMigrator } from './db/migrator.js';

const { createServer } = await import('vite');
await createMigrator().up();
const viteDevServer = await createServer({
  server: { middlewareMode: true, hmr: { port: Number(process.env.HMR_PORT) || 24678 } },
});
const app = await createApp({ viteDevServer });
app.listen(config.port, () => console.log(`Parosa dev server on ${config.appUrl}`));
