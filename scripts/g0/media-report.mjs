import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { filterEvidence } from './evidence.mjs';

const since='2026-11-03T02:18:00.000Z';
const rows=[];
for (const file of await readdir('.g0/evidence')) {
  if (!/^(messenger|zalo)-[a-f0-9-]+\.jsonl$/.test(file)) continue;
  for (const line of (await readFile(resolve('.g0/evidence',file),'utf8')).trim().split('\n')) {
    const r=JSON.parse(line);
    if (r.time>=since && /^media\.[a-z]+$/.test(r.event)) rows.push({time:r.time,runId:r.runId,platform:r.platform,event:r.event,...filterEvidence(r)});
  }
}
rows.sort((a,b)=>a.time.localeCompare(b.time));
const samples=JSON.parse(await readFile('.g0/media/fixtures/manifest.json','utf8')).fixtures;
const attestations=JSON.parse(await readFile('docs/g0/media-attestations.json','utf8'));
const summary={};
for (const target of attestations.authorizedTargets) {
  const [platform,kind]=target.split('_');
  const selected=rows.filter(x=>attestations.bindings?.[x.runId+':'+x.thread]===target);
  const accepted=selected.filter(x=>x.platform===platform && x.kind===kind && x.event==='media.send' && x.status==='accepted');
  const downloads=selected.filter(x=>x.platform===platform && x.kind===kind && x.event==='media.download' && x.status==='passed');
  const outbound={};
  for(const s of samples) outbound[s.id]={accepted:accepted.some(x=>x.fixture===s.id),userConfirmed:attestations.confirmation[target]?.includes(s.id)===true,matchingDownload:downloads.some(x=>x.self===true && x.sha256===s.sha256)};
  const inbound={};
  for(const phase of ['image','file','video','audio']) inbound[phase]={downloadedFromPeer:downloads.some(x=>x.phase===phase && x.self===false)};
  summary[target]={outbound,inbound,passed: Object.values(outbound).every(x=>x.accepted && x.userConfirmed) && Object.values(inbound).every(x=>x.downloadedFromPeer)};
}
const report={generatedAt:new Date().toISOString(),scope:'Small media fixtures in three authorized conversations; not full media/product parity',gate:Object.values(summary).every(x=>x.passed)?'passed_basic_media_with_limits':'partial_verified',summary,
  limitations:['No Zalo group media sends were authorized.','Albums, GIF/sticker send, large files, cancel/progress, expired URLs and media outage recovery remain separate tests.','A successful self echo/archive download does not prove receipt from another person.','Image/video transcoding can change SHA-256; matching file hashes are required only for unchanged originals.','Calls are deferred.'],
  fixtures:samples.map(({id,mime,bytes,sha256})=>({id,mime,bytes,sha256})),attestations,evidence:rows};
await writeFile('docs/g0/media-evidence.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({gate:report.gate,summary},null,2));
