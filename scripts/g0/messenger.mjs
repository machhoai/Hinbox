import { chromium } from 'playwright-core';
import { createInterface } from 'node:readline/promises';
import { createInterface as createLines } from 'node:readline';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { claimMediaAttempt } from './media.mjs';
import { Evidence } from './evidence.mjs';
import { saveSession, loadSession, deleteSession } from './private.mjs';

const evidence = new Evidence('messenger');
const executable = resolve('connectors/messenger-probe/bin/messenger-e2ee-probe.exe');
let browser;
let child;
let terminal;
let stopped = false;
let saveQueue = Promise.resolve();
let forget = false;
const targets = new Map();
async function authenticate() {
  if (!process.argv.includes('--fresh')) {
    const cached = await loadSession('messenger');
    if (cached) { evidence.record('auth.start', { phase: 'resume' }); return cached; }
  }
  console.log('Đăng nhập Facebook trong cửa sổ Edge riêng sắp mở; tự nhập mật khẩu/2FA. Không gửi cookie vào chat.');
  console.log('Cửa sổ này chỉ dùng xác thực. Probe chưa gửi tin, chưa đọc/giải mã tin E2EE.');
  browser = await chromium.launch({ channel: 'msedge', headless: false });
  const context = await browser.newContext(); // Ephemeral profile, no existing browser/account inspection.
  const page = await context.newPage();
  await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  const deadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < deadline && browser.isConnected()) {
    const values = Object.fromEntries((await context.cookies('https://www.facebook.com/')).map(x => [x.name, x.value]));
    if (['xs', 'c_user', 'datr'].every(name => values[name])) {
      await saveSession('messenger', { cookies: values });
      await browser.close(); browser = null;
      evidence.record('auth.browser', { status: 'cookies_captured' });
      return { cookies: values };
    }
    await new Promise(accept => setTimeout(accept, 1000));
  }
  throw new Error('INTERACTIVE_LOGIN_NOT_COMPLETED');
}

try {
  if (!existsSync(executable)) throw new Error('BUILD_PROBE_FIRST');
  const session = await authenticate();
  const credentials = session.cookies ? session : { cookies: session };
  child = spawn(executable, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr.resume(); // Never forward dependency errors or HTTP response data.
  child.stdin.on('error', () => {});
  const lines = createLines({ input: child.stdout });
  lines.on('line', line => {
    try {
      const { event, ...value } = JSON.parse(line);
      if (event === 'private_checkpoint') {
        // Do not log or expose cookie/key material. Persist serially to avoid stale writes.
        if (!forget) saveQueue = saveQueue.then(() => saveSession('messenger', {
          cookies: value.cookies, deviceStore: value.deviceStore, historyDevice: value.historyDevice,
        })).catch(() => evidence.record('session.save', { status: 'failed' }));
        return;
      }
      if (event === 'private_target') {
        if (!targets.has(value.alias)) targets.set(value.alias, { alias: value.alias, id: value.id, kind: value.kind }); return;
      }
      if (event === 'private_lookup') {
        for (const item of value.matches ?? []) targets.set(item.alias, item);
        console.log(JSON.stringify({ lookup: value.matches ?? [] }));
        evidence.record('lookup.result', { count: value.matches?.length ?? 0 }); return;
      }
      const allowed = { auth_complete: 'auth.complete', transport_event: 'transport.event',
        status: 'transport.status', error: 'probe.error', self_check: 'self_check',
        e2ee_ready: 'e2ee.ready', e2ee_connected: 'e2ee.connected', e2ee_disconnected: 'e2ee.disconnected',
        encrypted_message: 'message.encrypted', message_open: 'message.open', e2ee_event: 'e2ee.event',
        send_accepted: 'send.accepted', send_unknown: 'send.unknown',
        history_summary: 'history.summary', history_backup: 'history.backup',
        history_restored: 'history.restored', history_page: 'history.page',history_marker:'history.marker',history_payload:'history.payload',
        media_received:'media.received',media_upload:'media.upload',media_send:'media.send',media_download:'media.download',
        e2ee_device: 'e2ee.device', network_suspended: 'network.suspended', network_resumed: 'network.resumed' };
      if (!allowed[event]) return;
      if (value.kind) value.kind = String(value.kind).replace(/[^A-Za-z0-9_.:-]/g, '');
      if (value.phase) value.phase = String(value.phase).replace(/[^A-Za-z0-9_.:-]/g, '');
      evidence.record(allowed[event], value);
    } catch { evidence.record('protocol.error', { status: 'failed' }); }
  });
  child.on('error', () => { stopped = true; evidence.record('process.error', { status: 'failed' }); terminal?.close(); });
  child.on('exit', code => { stopped = true; evidence.record('process.exit', { code: code ?? -1 }); terminal?.close(); });
  child.stdin.write(JSON.stringify(credentials) + '\n');
  terminal = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  const batch = process.argv.includes('--batch') ? terminal[Symbol.asyncIterator]() : null;
  console.log('Media: media-send <alias> image|file|document|video|audio | media-download <alias> <message>.');
  console.log('Commands: status | reconnect | threads | send <tAlias> <text> | forget | quit.');
  console.log('E2EE sẽ đăng ký thiết bị thử khi cần. Cookie/khóa được lưu DPAPI; không tự gửi tin. threads chỉ hiện hội thoại đã nhận sự kiện, ID hiển thị riêng ở terminal.');
  while (!stopped) {
    let command;
    try {
      if (batch) { const item = await batch.next(); if (item.done) break; command = item.value.trim(); }
      else command = (await terminal.question('messenger> ')).trim();
    } catch { break; }
    if (command === 'forget') { forget = true; break; }
    if (command === 'quit') break;
    if (['status', 'reconnect', 'history-check', 'more-threads', 'suspend', 'resume','fault-offline'].includes(command)) child.stdin.write(command + '\n');
    else if (command.startsWith('lookup ')) {
      const query = JSON.parse(Buffer.from(command.slice(7), 'base64').toString('utf8'));
      if (typeof query.name === 'string' && ['user', 'group'].includes(query.kind))
        child.stdin.write(JSON.stringify({ op: 'lookup', name: query.name, kind: query.kind, folded: query.folded === true, id: query.id }) + '\n');
    }
    else if (command === 'threads') console.table([...targets.values()]);
    else if (command === 'restore-history') {
      let secret = await loadSession('messenger-pin');
      if (!secret || !/^\d{6}$/.test(secret.pin ?? '')) { evidence.record('history.pin', {status:'local_pin_missing'}); continue; }
      await deleteSession('messenger-pin');
      child.stdin.write(JSON.stringify({ op: 'restore-history', pin: secret.pin }) + '\n');
      secret = null;
    }
    else if (command.startsWith('history ')) {
      const alias = command.slice(8).trim();
      if (targets.has(alias) && targets.get(alias).encrypted === true) child.stdin.write(JSON.stringify({op:'history',alias})+'\n');
    }
    else if (command.startsWith('media-send ')) {
      const [,alias,fixture] = command.split(/\s+/);
      if (targets.has(alias) && ['image','file','document','video','audio'].includes(fixture)) {
        try {await claimMediaAttempt('messenger',targets.get(alias).id,fixture);child.stdin.write(JSON.stringify({op:'media-send',alias,fixture})+'\n');}
        catch {evidence.record('media.blocked',{status:'already_attempted',fixture});}
      }
    }
    else if (command.startsWith('media-download ')) {
      const [,alias,message] = command.split(/\s+/);
      if (targets.has(alias) && /^m\d+$/.test(message??'')) child.stdin.write(JSON.stringify({op:'media-download',alias,message})+'\n');
    }
    else if (command.startsWith('send ')) {
      const [, alias, ...words] = command.split(/\s+/);
      if (!targets.has(alias) || !words.length) { console.log('Chọn alias trong threads; ví dụ send t123abc G0 test'); continue; }
      evidence.record('send.request', { thread: alias, kind: targets.get(alias).kind });
      child.stdin.write(JSON.stringify({ op: 'send', alias, text: words.join(' ') }) + '\n');
    }
  }
} catch {
  evidence.record('probe.error', { status: 'failed', code: existsSync(executable) ? 'auth_or_runtime_failed' : 'build_probe_first' });
  process.exitCode = 1;
} finally {
  terminal?.close();
  if (child && !stopped) {
    child.stdin.end('quit\n');
    await new Promise(accept => {
      const killer = setTimeout(() => { child.kill(); }, 12000);
      child.once('close', () => { clearTimeout(killer); accept(); });
    });
  }
  await saveQueue;
  if (forget) await deleteSession('messenger');
  await browser?.close();
}
