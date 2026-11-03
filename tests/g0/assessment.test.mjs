import test from 'node:test';
import assert from 'node:assert/strict';
import { assess,recoveredKinds } from '../../scripts/g0/assessment.mjs';
const stamp=seconds=>new Date(Date.UTC(2026,10,2,0,0,seconds)).toISOString();
const row=(event,seconds,extra={})=>({platform:'zalo',runId:'test',event,time:stamp(seconds),...extra});

test('login alone cannot pass the core gate; self echoes cannot prove peer reception',()=>{
  const result=assess('zalo',[row('auth.complete',0,{status:'passed'}),row('message',1,{kind:'user',self:true})]);
  assert.equal(result.passedCore,false);assert.equal(result.gates.receiveUser,false);
});
test('send accepted without user delivery confirmation is not a confirmed send',()=>{
  const result=assess('zalo',[row('send.accepted',0,{status:'accepted',kind:'user'})]);
  assert.equal(result.gates.sendUserConfirmed,false);
});
test('outage recovery requires actual disconnection and a marker sent inside the gap',()=>{
  const prefix=[row('network.suspended',0,{phase:'injected_transport_outage'}),
    row('listener.disconnected',10,{code:1006}),row('network.resumed',30,{status:'requested'}),row('listener.connected',31)];
  const before=row('history.message',32,{kind:'user',markerMatched:true,sourceTimeMs:Date.parse(stamp(5))});
  assert.deepEqual(recoveredKinds([...prefix,before],'zalo'),[]);
  const valid=row('history.message',32,{kind:'user',markerMatched:true,sourceTimeMs:Date.parse(stamp(20))});
  assert.deepEqual(recoveredKinds([...prefix,valid,valid],'zalo'),['user']);
  assert.deepEqual(recoveredKinds([prefix[0],prefix[2],prefix[3],valid],'zalo'),[]);
});
test('Messenger bootstrap recovery permits a page loaded just before resume completes',()=>{
  const rows=[row('network.suspended',0,{phase:'injected_transport_outage',count:3}),
    row('history.marker',29,{phase:'bootstrap_after_reconnect',kind:'group',markerMatched:true,sourceTimeMs:Date.parse(stamp(20))}),
    row('network.resumed',30,{status:'requested'}),row('transport.event',31,{kind:'messagix.ConnectedEvent'}),row('e2ee.connected',31)];
  assert.deepEqual(recoveredKinds(rows,'messenger'),['group']);
});
