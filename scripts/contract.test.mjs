// Published-data contract. The site, SE Toolkit and the 360 Workbench (Pack Generator) —
// including versions already released in the Cribl marketplace — read index.json,
// e/<id>.json and library.json straight from GitHub Pages. They cannot be updated in step
// with this repo, so the build may only ADD fields. This test builds into a temporary folder
// and checks every shape those readers depend on (see src/goatpedia.ts loadLibrary/loadEntry
// and the Entry/Cve types in pack-generator v1.0.349 and se-toolkit src/lib/secpedia.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'goatpedia-contract-'));
execFileSync(process.execPath, ['scripts/build.js'], { cwd: ROOT, env: { ...process.env, GOATPEDIA_DIST: out }, stdio: 'pipe' });
const read = (f) => JSON.parse(fs.readFileSync(path.join(out, f), 'utf8'));
const index = read('index.json');
const library = read('library.json');

const isStr = (v) => typeof v === 'string';
const optStr = (v) => v === undefined || isStr(v);
const optArr = (v, each = () => true) => v === undefined || (Array.isArray(v) && v.every(each));
const CVE_ID = /^CVE-\d{4}-\d{4,}$/;

function checkCve(c, where, full) {
  assert.ok(c && typeof c === 'object', `${where}: CVE is an object`);
  assert.match(c.id, CVE_ID, `${where}: id`);
  // Readers call cvss.toFixed(1) and compare it with numbers.
  assert.ok(typeof c.cvss === 'number' && Number.isFinite(c.cvss) && c.cvss >= 0 && c.cvss <= 10, `${where} ${c.id}: cvss is a number 0–10`);
  assert.ok(c.kev === undefined || typeof c.kev === 'boolean', `${where} ${c.id}: kev is a boolean`);
  for (const k of ['title', 'scope', ...(full ? ['affected', 'fixed', 'detect', 'avoid'] : [])]) assert.ok(optStr(c[k]), `${where} ${c.id}: ${k} is a string`);
  if (full) for (const k of ['title', 'affected', 'detect', 'avoid']) assert.ok(isStr(c[k]), `${where} ${c.id}: ${k} present`);
  assert.ok(c.scope === undefined || ['device', 'traffic'].includes(c.scope), `${where} ${c.id}: scope`);
}

function checkEntry(e, where, full) {
  for (const k of ['id', 'name', 'short', 'vendor', 'category', 'summary']) assert.ok(isStr(e[k]), `${where}: ${k} is a string`);
  assert.ok(['full', 'stub'].includes(e.status), `${where}: status`);
  assert.ok(Array.isArray(e.sourcetypes) && e.sourcetypes.every((s) => isStr(s.st)), `${where}: sourcetypes`);
  assert.ok(index.categories[e.category], `${where}: category exists`);
  assert.ok(optArr(e.aka, isStr) && optArr(e.tags, isStr) && optStr(e.updated), `${where}: aka/tags/updated`);
  assert.ok(optArr(e.cves), `${where}: cves is an array`);
  for (const c of e.cves || []) checkCve(c, where, full);
  assert.ok(optArr(e.cveIds, (x) => CVE_ID.test(x)), `${where}: cveIds`);
  assert.ok(e.logo === undefined || (isStr(e.logo.src) && isStr(e.logo.title)), `${where}: logo`);
  assert.ok(optStr(e.cvesChecked), `${where}: cvesChecked is a string`);
  if (!full) return;
  assert.ok(e.facts === undefined || Object.values(e.facts).every(isStr), `${where}: facts`);
  assert.ok(e.placement === undefined || Array.isArray(e.placement.items), `${where}: placement.items`);
  assert.ok(optArr(e.howItWorks, (h) => isStr(h.title) && isStr(h.body)), `${where}: howItWorks`);
  assert.ok(e.traffic === undefined || (Array.isArray(e.traffic.handles) && Array.isArray(e.traffic.flow)), `${where}: traffic`);
  assert.ok(optArr(e.logs, (l) => isStr(l.type) && isStr(l.sourcetype) && isStr(l.format) && isStr(l.sample)), `${where}: logs`);
  assert.ok(optArr(e.detections, (d) => isStr(d.title) && isStr(d.severity) && Array.isArray(d.signals) && isStr(d.kql)), `${where}: detections`);
  assert.ok(optArr(e.optimizations, (o) => isStr(o.title) && isStr(o.how)), `${where}: optimizations`);
  assert.ok(optArr(e.references, (r) => isStr(r.title) && isStr(r.url)), `${where}: references`);
}

test('index.json has the shape loadLibrary() accepts', () => {
  assert.ok(isStr(index.built));
  assert.ok(index.categories && typeof index.categories === 'object' && !Array.isArray(index.categories));
  for (const [k, c] of Object.entries(index.categories)) assert.ok(isStr(c.label) && isStr(c.color) && isStr(c.icon), `category ${k}`);
  assert.ok(Array.isArray(index.entries) && index.entries.length > 0);
  for (const e of index.entries) checkEntry(e, `index.json ${e.id}`, false);
});

test('every card has an e/<id>.json that loadEntry() accepts', () => {
  for (const card of index.entries) {
    const file = path.join('e', `${card.id}.json`);
    assert.ok(fs.existsSync(path.join(out, file)), `${file} exists`);
    const e = read(file);
    assert.equal(e.id, card.id, `${file}: id matches`);
    checkEntry(e, file, e.status === 'full');
    assert.deepEqual((e.cves || []).map((c) => c.id), (card.cves || []).map((c) => c.id), `${file}: same CVEs as its card`);
  }
});

test('library.json (the fallback) still carries every full article', () => {
  assert.ok(isStr(library.built) && library.categories && Array.isArray(library.entries));
  assert.equal(library.entries.length, index.entries.length);
  for (const e of library.entries) checkEntry(e, `library.json ${e.id}`, e.status === 'full');
});

test('CVEs are published newest first (year, then sequence number)', () => {
  const key = (id) => id.split('-').slice(1).map(Number);
  const sorted = (ids) => ids.every((id, i) => i === 0 || (([y1, n1], [y2, n2]) => y1 > y2 || (y1 === y2 && n1 >= n2))(key(ids[i - 1]), key(id)));
  for (const e of index.entries) {
    const ids = (read(path.join('e', `${e.id}.json`)).cves || []).map((c) => c.id);
    assert.ok(sorted(ids), `${e.id}: ${ids.join(' ')}`);
  }
});

test('logo paths resolve to files', () => {
  for (const e of index.entries) if (e.logo) assert.ok(fs.existsSync(path.join(out, e.logo.src)), `${e.id}: ${e.logo.src}`);
});

test.after(() => fs.rmSync(out, { recursive: true, force: true }));
