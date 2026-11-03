import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const results=[];
for (const platform of ['messenger','zalo']) {
  const root=resolve('.g0/media/received',platform);
  for(const name of await readdir(root)) {
    if(!/^[a-f0-9]+\.bin$/.test(name))continue;
    const path=resolve(root,name);const data=await readFile(path);
    const sha256=createHash('sha256').update(data).digest('hex');
    let format='binary';
    if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))format='png';
    else if(data[0]===255 && data[1]===216)format='jpeg';
    else if(data.subarray(4,8).toString()==='ftyp')format='mp4_container';
    else if(data.subarray(0,4).toString()==='%PDF')format='pdf';
    else if(data[0]===80 && data[1]===75)format='zip_container';
    else if(!data.includes(0) && data.toString('utf8').includes('UnifiedInbox G0 test'))format='fixture_text';
    const result={platform,sha256,bytes:data.length,format};
    if(['png','jpeg','mp4_container'].includes(format)) {
      const decoded=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe','-i',path,'-f','null','-'],{windowsHide:true,timeout:60000,maxBuffer:1024*1024});
      result.fullyDecoded=decoded.status===0;
      const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height','-show_entries','format=duration','-of','json',path],{windowsHide:true,timeout:15000});
      if(probe.status===0) {const metadata=JSON.parse(probe.stdout.toString());result.streams=metadata.streams;result.duration=metadata.format?.duration;}
    }
    results.push(result);
  }
}
await writeFile('docs/g0/media-validation.json',JSON.stringify({generatedAt:new Date().toISOString(),scope:'Format/container checks and complete local decoding; no personal content or names',results},null,2)+'\n');
console.log(JSON.stringify({files:results.length,decoded:results.filter(x=>x.fullyDecoded===true).length,decodeFailures:results.filter(x=>x.fullyDecoded===false).length}));
