import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { open, readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

// The downloader owns a fresh process group. An interrupted npm must not keep
// writing after its deadline or leave children behind for the following test.
export async function runDownload(file, args, { cwd, env, log, timeoutMs }) {
  assert.ok(['darwin', 'linux'].includes(process.platform));
  const stream = await open(log, 'w', 0o600);
  let child, closed;
  try {
    child = spawn(file, args, {
      cwd, env, detached: true, stdio: ['ignore', stream.fd, stream.fd],
    });
    closed = once(child, 'close');
    closed.catch(() => {}); // Handle immediate spawn errors before closing our file descriptor.
  } finally {
    await stream.close();
  }
  const group = signal => {
    if (!Number.isInteger(child.pid) || child.pid < 2) return false;
    try {
      process.kill(-child.pid, signal);
      return true;
    } catch (error) {
      if (error.code === 'ESRCH') return false;
      throw error;
    }
  };
  let expired = false;
  const terminate = () => group('SIGKILL');
  const timer = setTimeout(() => { expired = true; terminate(); }, timeoutMs);
  process.once('exit', terminate);
  let code, signal;
  try {
    [code, signal] = await closed;
  } finally {
    clearTimeout(timer);
    process.removeListener('exit', terminate);
    if (group(0)) {
      terminate();
      for (let n = 0; n < 100 && group(0); n++) await pause(50);
      assert.ok(!group(0), 'Public SDK downloader did not exit cleanly');
    }
  }
  if (code === 0 && !expired) return;
  const logText = await readFile(log, 'utf8');
  const reason = logText.match(/npm error code (\w+)/)?.[1] ?? 'download failed';
  const failure = Error('SDK acquisition: ' + (expired ? 'timeout' : reason));
  failure.details = { log: 'sdk-install.log', timeoutMs, code, signal, killed: expired };
  throw failure;
}
