import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export const mediaRoot = resolve('.g0/media');
export const maxBytes = 20 * 1024 * 1024;
export async function fixture(id) {
  const manifest = JSON.parse(await readFile(resolve(mediaRoot,'fixtures/manifest.json'),'utf8'));
  const entry = manifest.fixtures.find(x=>x.id===id);
  if (!entry || !/^[a-z]+\.(png|txt|pdf|mp4|m4a)$/.test(entry.file)) throw new Error('INVALID_FIXTURE');
  const path = resolve(mediaRoot,'fixtures',entry.file).replaceAll('\\','/');
  const bytes = await readFile(path);
  if (bytes.length > maxBytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error('FIXTURE_CHANGED');
  return { ...entry, path, data:bytes };
}
export function allowedMediaURL(value, platform) {
  const url = new URL(value);
  // dlfl.vn was observed on the authenticated provider's own fixture upload/echo.
  const domains = platform === 'zalo' ? ['zadn.vn','zdn.vn','dlfl.vn','zaloapp.com','zalo.me','zaloapp.com.vn'] : ['fbcdn.net','fbsbx.com','facebook.com','messenger.com'];
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !domains.some(x=>url.hostname===x || url.hostname.endsWith('.'+x))) throw new Error('INVALID_MEDIA_HOST');
  return url.href;
}
// Exclusive persistent claims prevent accidental resend after a probe restart.
// A new attempt after an unknown result requires a separately authorized operator action.
export async function claimMediaAttempt(platform,target,id) {
  const root=resolve(mediaRoot,'attempts'); await mkdir(root,{recursive:true});
  const key=createHash('sha256').update(`${platform}:${target}:${id}`).digest('hex');
  await writeFile(resolve(root,key+'.json'),JSON.stringify({platform,fixture:id,time:new Date().toISOString()}),{flag:'wx'});
}
export async function downloadMedia(value, platform, fetcher=fetch) {
  let url = allowedMediaURL(value,platform);
  const signal = AbortSignal.timeout(60000);
  for (let n=0;n<5;n++) {
    const response = await fetcher(url,{redirect:'manual',signal});
    if ([301,302,303,307,308].includes(response.status)) { await response.body?.cancel(); url=allowedMediaURL(new URL(response.headers.get('location'),url).href,platform); continue; }
    if (!response.ok) { await response.body?.cancel(); throw new Error('MEDIA_HTTP_FAILED'); }
    if (Number(response.headers.get('content-length'))>maxBytes) { await response.body?.cancel(); throw new Error('MEDIA_TOO_LARGE'); }
    const chunks=[]; let length=0;
    for await (const part of response.body) { length+=part.length; if(length>maxBytes) throw new Error('MEDIA_TOO_LARGE'); chunks.push(part); }
    return Buffer.concat(chunks);
  }
  throw new Error('MEDIA_REDIRECT_LIMIT');
}
export async function saveMedia(bytes,platform) {
  if (!bytes.length || bytes.length>maxBytes) throw new Error('MEDIA_SIZE_INVALID');
  const root=resolve(mediaRoot,'received',platform); await mkdir(root,{recursive:true});
  const id=randomUUID().replaceAll('-','');
  await writeFile(resolve(root,id+'.bin'),bytes,{flag:'wx'});
  return { id,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex') };
}
