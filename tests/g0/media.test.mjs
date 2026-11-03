import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedMediaURL, downloadMedia } from '../../scripts/g0/media.mjs';

test('media URL validation rejects local addresses and credential redirects', async()=>{
  for (const url of ['http://a.zadn.vn/a','https://127.0.0.1/a','https://zadn.vn.evil.test/a','https://user:password@a.zadn.vn/a','https://a.zadn.vn:444/a']) assert.throws(()=>allowedMediaURL(url,'zalo'));
  assert.equal(allowedMediaURL('https://a.zadn.vn/sample','zalo'),'https://a.zadn.vn/sample');
  await assert.rejects(downloadMedia('https://a.zadn.vn/a','zalo',async()=>new Response(null,{status:302,headers:{location:'https://127.0.0.1/secret'}})));
});
test('media download rejects oversized data and preserves bytes',async()=>{
  await assert.rejects(downloadMedia('https://a.zadn.vn/a','zalo',async()=>new Response('x',{headers:{'content-length':String(21*1024*1024)}})));
  const data=await downloadMedia('https://a.zadn.vn/a','zalo',async()=>new Response(new Uint8Array([0,255,1,2])));
  assert.deepEqual([...data],[0,255,1,2]);
});
