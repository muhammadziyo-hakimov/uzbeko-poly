// Development: rebuild the client on change and restart the server on change.
import { spawn } from 'node:child_process';
const run = (args, env = {}) => spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } });
run(['scripts/build-client.mjs', '--watch']);
run(['--watch-path=src/server', '--watch-path=src/shared', 'src/server/index.ts'], { PORT: process.env.PORT ?? '3000' });
