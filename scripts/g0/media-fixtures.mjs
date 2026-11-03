import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = resolve('.g0/media/fixtures');
await mkdir(root, { recursive: true });
function ffmpeg(args) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true });
  if (result.status !== 0) throw new Error('FIXTURE_FFMPEG_FAILED: '+result.stderr?.toString());
}
const label = 'UnifiedInbox G0 test';
ffmpeg(['-f','lavfi','-i','color=c=0x2454a0:s=640x360:d=1','-vf',`drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='${label}':fontcolor=white:fontsize=30:x=30:y=150`,'-frames:v','1',resolve(root,'image.png')]);
ffmpeg(['-f','lavfi','-i','color=c=0x2454a0:s=640x360:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-vf',`drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='${label}':fontcolor=white:fontsize=30:x=30:y=150`,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart',resolve(root,'video.mp4')]);
ffmpeg(['-f','lavfi','-i','sine=frequency=440:duration=2','-c:a','aac','-metadata',`title=${label}`,resolve(root,'audio.m4a')]);
await writeFile(resolve(root,'file.txt'), `${label}\r\nMedia integrity fixture. No personal data.\r\n`, 'utf8');
const objects = ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
const stream = `BT /F1 20 Tf 30 100 Td (${label}) Tj ET\n`;
objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
let pdf = '%PDF-1.4\n'; const offsets = [0];
objects.forEach((obj,i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i+1} 0 obj\n${obj}\nendobj\n`; });
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
await writeFile(resolve(root,'document.pdf'),pdf);
const definitions = [['image','image.png','image/png'],['file','file.txt','text/plain'],['document','document.pdf','application/pdf'],['video','video.mp4','video/mp4'],['audio','audio.m4a','audio/mp4']];
const fixtures = [];
for (const [id,file,mime] of definitions) {
  const bytes = await readFile(resolve(root,file));
  fixtures.push({ id,file,mime,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex') });
}
await writeFile(resolve(root,'manifest.json'),JSON.stringify({label,fixtures},null,2)+'\n');
console.log(JSON.stringify({ fixtures:fixtures.length,root }));
