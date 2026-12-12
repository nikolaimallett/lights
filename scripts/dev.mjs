import { spawn } from 'node:child_process';
import { context } from 'esbuild';

const view = await context({
  entryPoints: ['src/view/main.ts'],
  bundle: true,
  sourcemap: true,
  outfile: 'public/view.js',
});
await view.watch();

const server = spawn('tsx', ['watch', 'src/server/index.ts'], { stdio: 'inherit' });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.kill(signal);
    view.dispose().finally(() => process.exit(0));
  });
}