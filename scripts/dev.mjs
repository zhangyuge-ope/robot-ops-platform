import { spawn } from 'node:child_process';
import process from 'node:process';

const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

const procs = [];

function run(label, cmd, args, env = {}) {
  const child = spawn(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
    shell: isWin && cmd === npm,
  });
  child.on('exit', (code) => {
    if (code && code !== 0) console.log(`[dev] ${label} 退出，code=${code}`);
    shutdown(code ?? 0);
  });
  procs.push(child);
  return child;
}

let closing = false;
function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  for (const p of procs) {
    try {
      p.kill();
    } catch {
      /* ignore */
    }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('[dev] 启动后端 API  http://127.0.0.1:3010');
run('api', process.execPath, ['server/index.js'], { PORT: '3010' });

console.log('[dev] 启动前端 Vite  http://127.0.0.1:5173');
run('web', npm, ['run', 'dev:web']);
