import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Evidence } from './evidence.mjs';
import { saveSession, loadSession, deleteSession } from './private.mjs';
const lock = JSON.parse(readFileSync('research/upstream-lock.json', 'utf8'));
const result = { node: process.version, platform: process.platform, arch: process.arch,
  go: existsSync('.tools/go/bin/go.exe'), edge: existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'),
  messengerProbe: existsSync('connectors/messenger-probe/bin/messenger-e2ee-probe.exe'), upstream: {} };
for (const [name, pin] of Object.entries(lock.repositories)) {
  const run = spawnSync('git', ['-C', resolve('research/upstream', name), 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  result.upstream[name] = { commit: run.status === 0 ? run.stdout.trim() : null,
    matchesPin: run.status === 0 && run.stdout.trim() === pin.commit };
}
try {
  await saveSession('test', { value: 'g0-dpapi-canary' });
  result.dpapi = (await loadSession('test'))?.value === 'g0-dpapi-canary';
} catch { result.dpapi = false; }
finally { await deleteSession('test'); }
console.log(JSON.stringify(result, null, 2));
const ready = result.platform === 'win32' && result.arch === 'x64' && result.go && result.edge && result.messengerProbe &&
  result.dpapi && Object.values(result.upstream).every(x => x.matchesPin);
new Evidence('test').record('doctor', { status: ready ? 'passed' : 'failed' });
if (!ready) process.exitCode = 1;
