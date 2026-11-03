import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { filterEvidence, Evidence } from '../../scripts/g0/evidence.mjs';
import { dpapi } from '../../scripts/g0/private.mjs';
import { createQRViewer } from '../../scripts/g0/qr.mjs';
import { FaultAgent } from '../../scripts/g0/network.mjs';

test('evidence discards credentials, message content, arbitrary strings and nested payloads', () => {
  const filtered = filterEvidence({ cookie: 'SECRET', token: 'SECRET', content: 'private message',
    error: new Error('SECRET'), pin:'123456', historyDevice:{key:'SECRET'}, rows: 3, kind: 'user', status: 'private message with spaces',
    count: { cookie: 'SECRET' }, durationMs: NaN });
  assert.deepEqual(filtered, { rows: 3, kind: 'user' });
});

test('injected Zalo outage rejects only the probe fetch implementation', async () => {
  const gate = new FaultAgent();
  try {
    gate.setOffline(true);
    await assert.rejects(gate.fetch('data:text/plain,test'),/G0_INJECTED_OUTAGE/);
    assert.equal(await (await fetch('data:text/plain,unaffected')).text(),'unaffected');
    gate.setOffline(false);
    assert.equal(await (await gate.fetch('data:text/plain,resumed')).text(),'resumed');
  } finally {gate.destroy();}
});

test('outage also closes upgraded sockets removed from the agent pool', async () => {
  const server=net.createServer(socket=>socket.on('error',()=>{}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const gate=new FaultAgent();
  const socket=gate.track(net.connect(server.address().port,'127.0.0.1'));
  try {
    await once(socket,'connect');
    socket.emit('agentRemove');
    const closed=once(socket,'close');
    gate.setOffline(true);await closed;
    assert.equal(socket.destroyed,true);
  } finally {socket.destroy();gate.destroy();await new Promise(accept=>server.close(accept));}
});

test('event evidence contains only per-run opaque identifiers and rejects invalid labels', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ui-g0-'));
  try {
    const first = new Evidence('test', root);
    const second = new Evidence('test', root);
    assert.equal(first.hash('private-id'), first.hash('private-id'));
    assert.notEqual(first.hash('private-id'), second.hash('private-id'));
    first.record('message', { thread: first.hash('private-id'), content: 'SECRET', cookie: 'SECRET' });
    assert.equal(first.record('e2ee.connected', { encrypted: true }).encrypted, true);
    const log = await readFile(first.file, 'utf8');
    assert.ok(!log.includes('SECRET') && !log.includes('private-id'));
    assert.throws(() => first.record('bad label SECRET'));
    assert.throws(() => new Evidence('../escape', root));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Windows DPAPI round-trips without storing plaintext', { skip: process.platform !== 'win32' }, async () => {
  const original = JSON.stringify({ token: 'test-canary-secret', unicode: 'Tiếng Việt' });
  const encrypted = await dpapi('protect', original);
  assert.ok(!encrypted.includes('test-canary-secret'));
  assert.equal(await dpapi('unprotect', encrypted), original);
  await assert.rejects(dpapi('unprotect', 'invalid-data'));
});

test('QR viewer is route-protected, no-store, and clears QR after authentication', async () => {
  const viewer = await createQRViewer();
  try {
    const origin = new URL(viewer.url).origin;
    assert.equal((await fetch(origin + '/')).status, 404);
    viewer.update('aGVsbG8=', 'ready');
    const page = await fetch(viewer.url);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.ok((await page.text()).includes('data:image/png;base64,aGVsbG8='));
    viewer.update(null, 'complete');
    assert.ok(!(await (await fetch(viewer.url)).text()).includes('data:image/png;base64,'));
    assert.throws(() => viewer.update('<script>', 'ready'));
    const invalidHostStatus = await new Promise((accept, reject) => {
      const req = request(viewer.url, { headers: { host: 'evil.example' } }, response => {
        response.resume(); accept(response.statusCode);
      });
      req.on('error', reject); req.end();
    });
    assert.equal(invalidHostStatus, 404);
  } finally { viewer.close(); }
});
