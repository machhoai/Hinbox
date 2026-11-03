const messageEvents = new Set(['message','message.encrypted','message.open']);
const connected = entry => entry.event === 'listener.connected' ||
  (entry.event === 'transport.event' && entry.kind === 'messagix.ConnectedEvent');

export function recoveredKinds(rows, platform) {
  const recovered = new Set();
  for (let index=0; index<rows.length; index++) {
    const start=rows[index];
    if(start.event!=='network.suspended'||start.phase!=='injected_transport_outage') continue;
    const rest=rows.slice(index+1).filter(x=>x.runId===start.runId);
    const end=rest.find(x=>x.event==='network.resumed'&&x.status==='requested');
    if(!end) continue;
    let lower=Date.parse(start.time);
    const upper=Date.parse(end.time);
    if(platform==='zalo') {
      const closed=rest.filter(x=>x.event==='listener.disconnected'&&Date.parse(x.time)<upper);
      if(!closed.length) continue;
      lower=Math.max(lower,...closed.map(x=>Date.parse(x.time)));
    } else if(!(start.count>0)) continue;
    if(!rest.some(x=>connected(x)&&Date.parse(x.time)>=upper)) continue;
    if(platform==='messenger'&&!rest.some(x=>x.event==='e2ee.connected'&&Date.parse(x.time)>=upper)) continue;
    for(const item of rest) {
      const time=Date.parse(item.time);
      const bootstrap=item.event==='history.marker'&&item.phase==='bootstrap_after_reconnect';
      if(item.markerMatched!==true || !Number.isFinite(item.sourceTimeMs) ||
        item.sourceTimeMs<=lower || item.sourceTimeMs>=upper) continue;
      if(time<upper && !(bootstrap && time>=upper-45000)) continue;
      if(time>upper+120000) continue;
      if(['user','group'].includes(item.kind)) recovered.add(item.kind);
    }
  }
  return [...recovered].sort();
}

export function assess(platform, allRows, attestations={}) {
  const rows=allRows.filter(x=>x.platform===platform).sort((a,b)=>a.time.localeCompare(b.time));
  const received=kind=>rows.some(x=>messageEvents.has(x.event)&&x.kind===kind&&x.self===false);
  const sent=kind=>rows.some(x=>x.event==='send.accepted'&&x.status==='accepted'&&x.kind===kind)&&
    (attestations.deliveryConfirmed??[]).some(x=>x.platform===platform&&x.kind===kind);
  const resume=rows.some(x=>x.event==='auth.start'&&x.phase==='resume'&&
    rows.some(y=>y.runId===x.runId&&y.event==='auth.complete'&&y.status==='passed')&&
    rows.some(y=>y.runId===x.runId&&connected(y)));
  const recovery=recoveredKinds(rows,platform);
  const history=platform==='messenger'
    ? rows.some(x=>x.event==='history.restored'&&x.status==='passed')&&rows.some(x=>x.event==='history.page'&&x.status==='passed'&&x.encrypted===true&&x.count>0)
    : ['user','group'].every(kind=>rows.some(x=>x.event==='history.batch'&&x.kind===kind&&x.count>0));
  const gates={login:rows.some(x=>x.event==='auth.complete'&&x.status==='passed'),
    receiveUser:received('user'),receiveGroup:received('group'),
    sendUserConfirmed:sent('user'),sendGroupConfirmed:sent('group'),resumeConnection:resume,
    recoverUser:recovery.includes('user'),recoverGroup:recovery.includes('group'),historyAssessed:history};
  return {platform,gates,passedCore:Object.values(gates).every(Boolean),recoveredKinds:recovery,
    sendsAccepted:rows.filter(x=>x.event==='send.accepted').length,
    messagesFromPeers:rows.filter(x=>messageEvents.has(x.event)&&x.self===false).length,
    historyPages:rows.filter(x=>['history.batch','history.page','history.summary'].includes(x.event)).length};
}
