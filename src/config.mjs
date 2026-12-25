import { open, lstat } from 'node:fs/promises';
import { constants } from 'node:fs';

const FIELDS = new Set(['name', 'description', 'siteUrl', 'indexable']);
const safeString = (value, field, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
    throw new Error(`Invalid config field: ${field}`);
  }
  return value.trim();
};

export function validateConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !FIELDS.has(k))) throw new Error('Invalid config object or unknown fields');
  const name = safeString(input.name, 'name', 80);
  const description = safeString(input.description, 'description', 240);
  const raw = safeString(input.siteUrl, 'siteUrl', 253);
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(raw)) throw new Error('siteUrl must be a root HTTPS domain without credentials, port, query or fragment');
  let url;
  try { url = new URL(raw); } catch { throw new Error('Invalid siteUrl'); }
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/i.test(url.hostname)
      || url.hostname.endsWith('-')) throw new Error('siteUrl must be a domain name');
  const indexable = Object.hasOwn(input, 'indexable') ? input.indexable : false;
  if (typeof indexable !== 'boolean') throw new Error('indexable must be a boolean');
  const reserved = /(?:^|\.)(?:test|example|invalid|localhost|local|localdomain|internal|intranet|corp|alt|onion|home|lan|arpa)$/i.test(url.hostname) ||
    /(?:^|\.)example\.(?:com|net|org)$/i.test(url.hostname);
  if (indexable && reserved) throw new Error('Set a real production domain before enabling indexing');
  return Object.freeze({name, description, siteUrl: url.origin, indexable});
}

// JSON.parse first validates all syntax. Then scan string tokens at root depth,
// ignoring string contents (including escaped quotes) and nested object keys.
function rejectDuplicateFields(json) {
  let depth = 0;
  const seen = new Set();
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
    else if (ch === '"') {
      const start = i++;
      for (; i < json.length; i++) {
        if (json[i] === '\\') i++;
        else if (json[i] === '"') break;
      }
      if (depth === 1) {
        let next = i + 1;
        while (next < json.length && /[ \t\r\n]/.test(json[next])) next++;
        if (json[next] === ':') {
          const key = JSON.parse(json.slice(start, i + 1));
          if (seen.has(key)) throw new Error('Duplicate config field');
          seen.add(key);
        }
      }
    }
  }
}

const MAX_BYTES = 8192;
const sane = s => s.isFile() && !s.isSymbolicLink() && s.nlink === 1n &&
  s.size <= BigInt(MAX_BYTES);
const same = (a, b) => sane(a) && sane(b) &&
  ['dev','ino','size','mtimeNs','ctimeNs','nlink'].every(k => a[k] === b[k]);

export async function loadConfig(path) {
  // Intended for a trusted local filesystem; parent paths must not be moved
  // concurrently. Check identity around bounded descriptor reads; do not rely
  // on a path-based read after lstat.
  const before = await lstat(path, {bigint:true});
  if (!sane(before)) throw new Error('Config must be a single-link regular JSON file no larger than 8 KiB');
  const handle = await open(path, constants.O_RDONLY |
    (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  let data;
  try {
    const opened = await handle.stat({bigint:true});
    if (!same(before, opened)) throw new Error('Config changed during open');
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let count = 0;
    while (count < buffer.length) {
      const result = await handle.read(buffer, count, buffer.length - count, count);
      if (!result.bytesRead) break;
      count += result.bytesRead;
    }
    const after = await handle.stat({bigint:true});
    const finalPath = await lstat(path, {bigint:true});
    if (count > MAX_BYTES || !same(opened, after) || !same(after, finalPath) ||
        BigInt(count) !== opened.size) throw new Error('Config exceeded its limit or changed during read');
    data = buffer.subarray(0, count);
  } finally {
    await handle.close();
  }
  let json, parsed;
  try {
    json = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data);
    parsed = JSON.parse(json);
  } catch { throw new Error('Config is not valid UTF-8 JSON'); }
  rejectDuplicateFields(json);
  return validateConfig(parsed);
}
