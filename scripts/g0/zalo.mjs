import { createInterface } from 'node:readline/promises';
import { Zalo, ThreadType, LoginQRCallbackEventType } from 'zca-js';
import { Evidence } from './evidence.mjs';
import { saveSession, loadSession, deleteSession } from './private.mjs';
import { createQRViewer, openBrowser } from './qr.mjs';
import { FaultAgent } from './network.mjs';
import { fixture, downloadMedia, saveMedia, claimMediaAttempt } from './media.mjs';

const evidence = new Evidence('zalo');
const viewer = await createQRViewer();
let api;
let readline;
const network = new FaultAgent();
const zalo = new Zalo({ logging: false, checkUpdate: false, selfListen: true, agent:network,polyfill:network.fetch.bind(network),
  imageMetadataGetter:async path=>{
    const sample=await fixture('image');
    if (path!==sample.path) throw new Error('ONLY_FIXTURE_IMAGE_ALLOWED');
    return {width:sample.data.readUInt32BE(16),height:sample.data.readUInt32BE(20),size:sample.bytes};
  } });
const recent = new Map();
let counter = 0;
let historyTimer;
let historyBusy = false;
let qrAttempts = 0;
const mediaItems = new Map();
const mediaSent = new Set();

function observe(message, historical = false) {
  const data = message.data ?? {};
  const kind = message.type === ThreadType.Group ? 'group' : 'user';
  const key = `${kind}:${message.threadId}`;
  if (!recent.has(key)) recent.set(key, { alias: `t${++counter}`, id: message.threadId, kind });
  recent.get(key).lastSender = typeof data.dName === 'string' ? data.dName : '';
  if (typeof data.content === 'object' && data.content) {
    const phase = ({'chat.photo':'image','chat.video.msg':'video','chat.voice':'audio','share.file':'file','chat.sticker':'sticker'})[data.msgType] ?? 'other';
    const url = data.content.href;
    const id = evidence.hash(`${key}:${data.msgId ?? data.cliMsgId}`);
    if (typeof url === 'string' && mediaItems.size < 200 && !mediaItems.has(id)) {
      mediaItems.set(id,{url,key,phase,self:!!message.isSelf,kind,params:data.content.params});
      evidence.record('media.received',{message:id,thread:recent.get(key).alias,kind,phase,self:!!message.isSelf,sourceTimeMs:Number(data.ts),restored:historical});
    }
  }
  evidence.record(historical ? 'history.message' : 'message', { kind,
    thread: evidence.hash(key), message: evidence.hash(data.msgId ?? data.cliMsgId ?? ''),
    self: !!message.isSelf, phase: typeof data.content === 'string' ? 'text' : 'attachment',
    sourceTimeMs:Number(data.ts),markerMatched:data.content==='G0-NETWORK' });
  // No message body, display name, sender ID, URL or raw error in console/evidence.
}

function help() {
  console.log('Media: media-send <alias> image|file|document|video|audio | media-download <alias> <message>.');
  console.log('Commands: help | threads | friends | groups | history user | history group | group-history <id> | send <tAlias> <text> | reconnect | forget | quit');
  console.log('threads shows only observed opaque aliases. friends/groups display IDs and names ONLY in this local terminal, not evidence. send is manual and never retries automatically.');
}

async function main() {
  console.log('G0 Zalo: connector không chính thức; không tự gửi tin hoặc đánh dấu đọc.');
  const cached = process.argv.includes('--fresh') ? null : await loadSession('zalo');
  evidence.record('auth.start', { phase: cached ? 'resume' : 'qr' });
  if (cached) api = await zalo.login(cached);
  else {
    openBrowser(viewer.url);
    console.log(`Mở trang QR cục bộ nếu trình duyệt chưa hiện: ${viewer.url}`);
    api = await zalo.loginQR(undefined, event => {
      if (event.type === LoginQRCallbackEventType.QRCodeGenerated) {
        qrAttempts++;
        viewer.update(event.data.image, 'ready'); evidence.record('auth.qr', { status: 'generated' });
      } else if (event.type === LoginQRCallbackEventType.QRCodeScanned) {
        viewer.update(null, 'scanned'); evidence.record('auth.qr', { status: 'scanned' });
      } else if (event.type === LoginQRCallbackEventType.QRCodeExpired) {
        viewer.update(null, 'expired');
        evidence.record('auth.qr', { status: 'expired' });
        if (qrAttempts < 4) event.actions.retry();
        else event.actions.abort();
      } else if (event.type === LoginQRCallbackEventType.QRCodeDeclined) {
        viewer.update(null, 'declined'); event.actions.abort();
      }
    });
  }
  const ctx = api.getContext();
  await saveSession('zalo', { cookie: ctx.cookie.toJSON().cookies, imei: ctx.imei, userAgent: ctx.userAgent });
  viewer.update(null, 'complete');
  evidence.record('auth.complete', { status: 'passed', phase: cached ? 'resume' : 'qr' });
  api.listener.on('message', message => observe(message));
  api.listener.on('old_messages', messages => {
    clearTimeout(historyTimer); historyBusy = false;
    const times = messages.map(x => Number(x.data?.ts)).filter(x => Number.isFinite(x) && x > 0);
    evidence.record('history.batch', { count: messages.length,
      kind: messages[0]?.type === ThreadType.Group ? 'group' : 'user',
      oldestMs: times.length ? Math.min(...times) : 0, newestMs: times.length ? Math.max(...times) : 0 });
    messages.forEach(message => observe(message, true));
  });
  api.listener.on('connected', () => evidence.record('listener.connected', { connected: true }));
  api.listener.on('disconnected', code => evidence.record('listener.disconnected', { code }));
  api.listener.on('closed', code => evidence.record('listener.closed', { code }));
  api.listener.on('error', () => evidence.record('listener.error', { status: 'failed' }));
  for (const name of ['reaction', 'undo', 'seen_messages', 'delivered_messages', 'group_event']) {
    api.listener.on(name, () => evidence.record('event.' + name, { status: 'observed' }));
  }
  api.listener.start({ retryOnClose: false });
  readline = createInterface({ input: process.stdin, output: process.stdout, historySize: 0 });
  const batch = process.argv.includes('--batch') ? readline[Symbol.asyncIterator]() : null;
  help();
  while (true) {
    let line;
    try {
      if (batch) { const item = await batch.next(); if (item.done) break; line = item.value; }
      else line = await readline.question('zalo> ');
    } catch { break; }
    const [command, ...args] = line.trim().split(/\s+/);
    try {
      if (!command) continue;
      if (command === 'quit') break;
      if (command === 'help') help();
      else if (command === 'lookup') {
        const query = JSON.parse(Buffer.from(args[0] ?? '', 'base64').toString('utf8'));
        const normalizeName = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().trim();
        const exactName = String(query.name ?? '').normalize('NFC').trim();
        if (!exactName || !['user', 'group'].includes(query.kind)) throw new Error('INVALID_LOOKUP');
        let matches;
        if (query.kind === 'user') {
          const friends = await api.getAllFriends();
          matches = friends.filter(x => [x.displayName, x.zaloName].some(name =>
            typeof name === 'string' && (query.folded ? normalizeName(name) === normalizeName(exactName) : name.normalize('NFC').trim() === exactName)))
            .map(x => ({ id: x.userId, name: x.displayName }));
        } else {
          const groups = Object.keys((await api.getAllGroups()).gridVerMap);
          matches = [];
          for (let index = 0; index < groups.length; index += 20) {
            const data = await api.getGroupInfo(groups.slice(index, index + 20));
            for (const [id, info] of Object.entries(data.gridInfoMap)) {
              if (info.name?.normalize('NFC').trim() === exactName) matches.push({ id, name: info.name });
            }
          }
        }
        const result = matches.map(value => {
          const key = `${query.kind}:${value.id}`;
          if (!recent.has(key)) recent.set(key, { alias: `t${++counter}`, id: value.id, kind: query.kind });
          return { ...value, kind: query.kind, alias: recent.get(key).alias };
        });
        // Narrow lookup results only; never written to shared evidence.
        console.log(JSON.stringify({ lookup: result }));
        evidence.record('lookup.result', { count: result.length, kind: query.kind });
      }
      else if (command === 'threads') console.table([...recent.values()]);
      else if (command === 'friends') {
        const data = await api.getAllFriends(100, 1);
        console.table(data.map(x => ({ id: x.userId, name: x.displayName })));
        evidence.record('contacts.list', { friends: data.length });
      } else if (command === 'groups') {
        const data = await api.getAllGroups();
        console.table(Object.keys(data.gridVerMap).map(id => ({ id })));
        evidence.record('groups.list', { groups: Object.keys(data.gridVerMap).length });
      } else if (command === 'history' && ['user', 'group'].includes(args[0])) {
        if (historyBusy) { console.log('Đang chờ batch trước; thử lại sau.'); continue; }
        historyBusy = true;
        api.listener.requestOldMessages(args[0] === 'group' ? ThreadType.Group : ThreadType.User);
        historyTimer = setTimeout(() => { historyBusy = false; evidence.record('history.timeout', { status: 'inconclusive' }); }, 20000);
        evidence.record('history.request', { kind: args[0] });
      } else if (command === 'group-history' && /^\d+$/.test(args[0] ?? '')) {
        const data = await api.getGroupChatHistory(args[0], 20);
        evidence.record('history.group', { count: data.groupMsgs.length });
        data.groupMsgs.forEach(message => observe(message, true));
      } else if (command === 'media-send') {
        const target = [...recent.values()].find(x=>x.alias===args[0]);
        const sample = await fixture(args[1]);
        const once = `${target?.id}:${sample.id}`;
        if (!target || mediaSent.has(once)) throw new Error('INVALID_OR_ALREADY_ATTEMPTED');
        await claimMediaAttempt('zalo',target.id,sample.id);
        mediaSent.add(once);
        const type = target.kind === 'group' ? ThreadType.Group : ThreadType.User;
        let sent = false;
        try {
          if (sample.id === 'video' || sample.id === 'audio') {
            const uploads = await api.uploadAttachment([sample.path],target.id,type);
            const uploaded = uploads.find(x=>x.fileUrl);
            if (!uploaded) throw new Error('UPLOAD_URL_MISSING');
            evidence.record('media.upload',{status:'accepted',fixture:sample.id,thread:target.alias,kind:target.kind});
            if (sample.id === 'audio') { sent=true; await api.sendVoice({voiceUrl:uploaded.fileUrl},target.id,type); }
            else {
              const image = await fixture('image');
              const thumbs = await api.uploadAttachment([image.path],target.id,type);
              const thumb = thumbs.find(x=>x.fileType==='image');
              if (!thumb) throw new Error('THUMBNAIL_MISSING');
              sent=true;
              await api.sendVideo({videoUrl:uploaded.fileUrl,thumbnailUrl:thumb.normalUrl,duration:2000,width:640,height:360,msg:'UnifiedInbox G0 test'},target.id,type);
            }
          } else {
            sent=true;
            await api.sendMessage({msg:'',attachments:[sample.path]},target.id,type);
          }
          evidence.record('media.send',{status:'accepted',fixture:sample.id,thread:target.alias,kind:target.kind,bytes:sample.bytes});
        } catch { evidence.record(sent?'media.send':'media.upload',{status:sent?'unknown':'failed',fixture:sample.id,thread:target.alias,kind:target.kind}); }
      } else if (command === 'media-shape') {
        const item=mediaItems.get(args[0]);
        if (item) {
          let parsed;try {parsed=new URL(item.url);} catch {}
          let params;try {params=JSON.parse(item.params);} catch {}
          console.log(JSON.stringify({shape:{protocol:parsed?.protocol,host:parsed?.hostname,paramsKeys:params?Object.keys(params):[]}}));
        }
      } else if (command === 'media-download') {
        const target = [...recent.values()].find(x=>x.alias===args[0]);
        const item = mediaItems.get(args[1]);
        if (!target || !item || item.key !== `${target.kind}:${target.id}`) throw new Error('MEDIA_TARGET_MISMATCH');
        try {
          const data = await downloadMedia(item.url,'zalo',network.fetch.bind(network));
          const saved = await saveMedia(data,'zalo');
          evidence.record('media.download',{status:'passed',message:args[1],thread:target.alias,kind:target.kind,phase:item.phase,self:item.self,bytes:saved.bytes,sha256:saved.sha256});
        } catch (error) { evidence.record('media.download',{status:'failed',message:args[1],thread:target.alias,code:['INVALID_MEDIA_HOST','MEDIA_HTTP_FAILED','MEDIA_TOO_LARGE','MEDIA_REDIRECT_LIMIT'].includes(error.message)?error.message:'download_error'}); }
      } else if (command === 'send') {
        const target = [...recent.values()].find(x => x.alias === args[0]);
        const text = args.slice(1).join(' ');
        if (!target || !text) { console.log('Dùng alias của hội thoại vừa nhận tin (threads), ví dụ send t1 G0 test.'); continue; }
        // Explicit operator command is the only path which sends a message.
        evidence.record('send.request', { kind: target.kind, thread: evidence.hash(`${target.kind}:${target.id}`) });
        try {
          await api.sendMessage(text, target.id, target.kind === 'group' ? ThreadType.Group : ThreadType.User);
          evidence.record('send.accepted', { status: 'accepted', kind: target.kind });
        } catch { evidence.record('send.unknown', { status: 'unknown' }); }
      } else if (command === 'fault-offline') {
        network.setOffline(true); evidence.record('network.suspended',{phase:'injected_transport_outage',connected:false});
      } else if (command === 'resume') {
        network.setOffline(false);api.listener.stop();await new Promise(resolve=>setTimeout(resolve,1000));
        api.listener.start({retryOnClose:false});evidence.record('network.resumed',{phase:'controlled_reconnect',status:'requested'});
      } else if (command === 'reconnect') {
        api.listener.stop();
        await new Promise(resolve => setTimeout(resolve, 1000));
        api.listener.start({ retryOnClose: false });
      } else if (command === 'forget') {
        await deleteSession('zalo'); console.log('Đã xóa phiên local; không thu hồi phiên trên server.'); break;
      } else help();
    } catch { evidence.record('command.error', { status: 'failed' }); }
  }
}

try { await main(); }
catch { evidence.record('probe.error', { status: 'failed' }); process.exitCode = 1; }
finally {
  clearTimeout(historyTimer); readline?.close(); api?.listener.stop(); viewer.close();
}
