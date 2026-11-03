import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';

// A strict allowlist, rather than recursive redaction of unknown upstream payloads.
const fields = new Set(['status', 'phase', 'code', 'count', 'groups', 'friends', 'self',
  'kind', 'thread', 'message', 'encrypted', 'durationMs', 'connected', 'tables', 'rows',
  'oldestMs', 'newestMs', 'payloadType', 'restored', 'markerMatched', 'sourceTimeMs', 'fixture', 'bytes', 'sha256']);

export function filterEvidence(value = {}) {
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (!fields.has(key)) continue;
    if (typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) result[key] = item;
    // Strings may only be machine labels or opaque hashed IDs. No arbitrary messages/errors.
    if (typeof item === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(item)) result[key] = item;
  }
  return result;
}

export class Evidence {
  constructor(platform, root = resolve('.g0/evidence')) {
    if (!['zalo', 'messenger', 'test'].includes(platform)) throw new Error('INVALID_PLATFORM');
    this.platform = platform;
    this.runId = randomUUID();
    this.key = randomBytes(32);
    mkdirSync(root, { recursive: true });
    this.file = resolve(root, `${platform}-${this.runId}.jsonl`);
  }
  hash(value) {
    return createHmac('sha256', this.key).update(String(value)).digest('hex').slice(0, 24);
  }
  record(event, value = {}) {
    if (!/^[a-z][a-z0-9_.]{0,69}$/.test(event)) throw new Error('INVALID_EVENT_LABEL');
    const entry = { time: new Date().toISOString(), runId: this.runId,
      platform: this.platform, event, ...filterEvidence(value) };
    appendFileSync(this.file, JSON.stringify(entry) + '\n', { mode: 0o600 });
    console.log(JSON.stringify(entry));
    return entry;
  }
}
