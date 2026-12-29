import { spawn } from 'node:child_process';

const RUN_LIMIT_MS = 30_000;

/**
 * Runs the author's code to read what it holds (ADR-041): in a process of its own that may touch
 * neither disk nor network nor start others. `reader` is that process's program: it takes the code
 * from stdin and prints JSON.
 */
export function runIsolated(reader: string, code: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--permission', '-e', reader], {
      // Nothing of ours is in its environment; Windows needs its own folder to start a program.
      env: process.env['SystemRoot'] ? { SystemRoot: process.env['SystemRoot'] } : {},
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: RUN_LIMIT_MS,
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', reject);
    child.on('close', (exit) => {
      if (exit === 0) resolve(Buffer.concat(out).toString('utf8'));
      else reject(new Error(`Lessons were not read: ${Buffer.concat(err).toString('utf8')}`));
    });
    child.stdin.on('error', () => {}); // the reason is in stderr
    child.stdin.end(code);
  });
}
