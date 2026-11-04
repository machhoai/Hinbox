import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

export const privateDir = resolve('.g0');

// Secrets travel over stdin, never command arguments or a plaintext temp file.
export function dpapi(mode, data) {
  if (process.platform !== 'win32') throw new Error('WINDOWS_DPAPI_REQUIRED');
  const script = `[Console]::InputEncoding = [Text.UTF8Encoding]::new($false); [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Security; $inputValue = [Console]::In.ReadToEnd(); ` +
    (mode === 'protect'
      ? `$inputBytes = [Text.Encoding]::UTF8.GetBytes($inputValue); $outputBytes = [Security.Cryptography.ProtectedData]::Protect($inputBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($outputBytes))`
      : `$inputBytes = [Convert]::FromBase64String($inputValue); $outputBytes = [Security.Cryptography.ProtectedData]::Unprotect($inputBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Text.Encoding]::UTF8.GetString($outputBytes))`);
  return new Promise((accept, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('SECRET_STORE_TIMEOUT')); }, 15000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', value => { output += value; });
    child.stderr.resume(); // Never emit raw DPAPI errors or input.
    child.on('error', () => { clearTimeout(timer); reject(new Error('SECRET_STORE_UNAVAILABLE')); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) accept(output);
      else reject(new Error('SECRET_STORE_FAILED'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(data);
  });
}

function sessionPath(name) {
  if (!['zalo', 'messenger', 'messenger-pin', 'test'].includes(name)) throw new Error('INVALID_SESSION_NAME');
  return resolve(privateDir, `${name}.dpapi`);
}

export async function saveSession(name, value) {
  const protectedValue = await dpapi('protect', JSON.stringify(value));
  await mkdir(privateDir, { recursive: true });
  const target = sessionPath(name);
  const temp = `${target}.tmp`;
  await writeFile(temp, protectedValue, { mode: 0o600 });
  await rename(temp, target);
}

export async function loadSession(name) {
  let protectedValue;
  try { protectedValue = await readFile(sessionPath(name), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  return JSON.parse(await dpapi('unprotect', protectedValue));
}

export async function deleteSession(name) {
  await rm(sessionPath(name), { force: true });
}
