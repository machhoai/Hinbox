import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { filterEvidence } from './evidence.mjs';
import { assess } from './assessment.mjs';

const root = resolve('.g0/evidence');
const evidence = [];
for (const file of await readdir(root)) {
  if (!/^(messenger|zalo)-[a-f0-9-]+\.jsonl$/.test(file)) continue;
  const lines = (await readFile(resolve(root, file), 'utf8')).trim().split('\n');
  for (const line of lines) {
    const entry = JSON.parse(line);
    if (!['messenger', 'zalo'].includes(entry.platform) || !/^[a-z][a-z0-9_.]{0,69}$/.test(entry.event)) continue;
    evidence.push({ time: entry.time, runId: entry.runId, platform: entry.platform,
      event: entry.event, ...filterEvidence(entry) });
  }
}
evidence.sort((a, b) => a.time.localeCompare(b.time));
const summary = {};
let attestations={};
try {attestations=JSON.parse(await readFile('docs/g0/attestations.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
for (const platform of ['messenger', 'zalo']) {
  const rows = evidence.filter(entry => entry.platform === platform);
  summary[platform] = {
    loginCompleted: rows.some(x => x.event === 'auth.complete' && x.status === 'passed'),
    connectedObserved: rows.some(x => x.event === 'listener.connected' ||
      (x.event === 'transport.event' && x.kind === 'messagix.ConnectedEvent')),
    encryptedChannelConnected: rows.some(x => x.event === 'e2ee.connected'),
    observedMessageEvents: rows.filter(x => ['message', 'message.encrypted','message.open'].includes(x.event)).length,
    sendsAccepted: rows.filter(x => x.event === 'send.accepted').length,
    historyBatches: rows.filter(x => ['history.batch', 'history.group'].includes(x.event)).length,
    assessment: assess(platform,evidence,attestations),
  };
}
const report = { generatedAt: new Date().toISOString(), scope: 'G0 prototype evidence; not product acceptance',
  gate: Object.values(summary).every(x=>x.assessment.passedCore)?'passed_core_with_limits':'not_passed',
  limitations:['Full platform feature parity has not been achieved.','Media send/download/voice/video calls are not comprehensively verified.','Outage tests are isolated probe transport faults, not OS-wide network tests.'],
  summary, evidence };
await mkdir('docs/g0', { recursive: true });
await writeFile('docs/g0/evidence.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...summary, report: 'docs/g0/evidence.json', gate: report.gate }, null, 2));
