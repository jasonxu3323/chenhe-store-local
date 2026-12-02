'use strict';
/** Phase-1 acceptance self-test. Runs against the local JSON store and RESETS it afterwards. */
const assert = require('assert');
const db = require('./db');
const catalog = require('./api/catalog');
const imports = require('./api/imports');
const agent = require('./adapters/agent');
const ops = require('./api/operations');

const results = [];
function check(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: e.message }); }
}

db.resetToSeed();

check('catalog starts empty (no fabricated products)', () => {
  const r = catalog.list({}, 'store');
  assert.strictEqual(r.items.length, 0);
  assert.strictEqual(r.state, 'empty_catalog');
});

check('overview metrics are blank / not-connected, not invented', () => {
  const o = ops.overview();
  assert.strictEqual(o.metrics[0].value, '—');
  assert.ok(o.metrics[0].note.includes('not connected'));
  assert.strictEqual(o.live, false);
  assert.strictEqual(o.setupDone <= o.setupTotal, true);
});

check('a created product is always a draft', () => {
  const out = catalog.create({ title: 'Test item', sku: 'TEST-001', category: 'Interior', price: 12.5 });
  assert.ok(out.item, out.error);
  assert.strictEqual(out.item.status, 'draft');
  assert.strictEqual(catalog.list({}, 'store').items.length, 0);
});

check('publishing without an approved human review is blocked', () => {
  const p = db.get('products')[0];
  const out = catalog.setStatus(p.id, 'published');
  assert.ok(out.error);
  assert.match(out.error, /human review/i);
});

check('agents cannot publish / change price / adjust stock / refund', () => {
  ['publish_product', 'price_change', 'stock_adjust', 'refund', 'order_cancel'].forEach(a => {
    assert.strictEqual(agent.assertAllowed(a, 'agent').allowed, false, a);
  });
});

check('import pipeline: upload → map → validate → draft → review → publish', () => {
  const csv = 'Product Name,SKU,Category,Price,Stock\nTest Organizer,IMP-001,Storage,19.99,5\nBROKEN,,Nope,abc,-2';
  const up = imports.upload({ csv, fileName: 'selftest.csv' });
  assert.ok(up.item, up.error);
  assert.strictEqual(up.item.status, 'uploaded');
  const map = imports.mapFields(up.item.id, {
    'Product Name': 'title', SKU: 'sku', Category: 'category', Price: 'price', Stock: 'onHand'
  });
  assert.strictEqual(map.item.status, 'mapped');
  const val = imports.validate(up.item.id);
  assert.strictEqual(val.item.status, 'validated');
  assert.strictEqual(val.item.validCount, 1);
  assert.ok(val.item.errors.length >= 3, 'invalid row must produce field errors');
  const drafts = imports.createDrafts(up.item.id);
  assert.strictEqual(drafts.created, 1);
  const q = db.get('reviewQueue').find(r => r.jobId === up.item.id);
  assert.strictEqual(q.status, 'pending');
  const rejectedByAgent = imports.review(q.id, 'approved', 'agent', 'Agent');
  assert.ok(rejectedByAgent.error, 'agent must not approve');
  const approved = imports.review(q.id, 'approved', 'Xu (Owner)', 'Owner');
  assert.strictEqual(approved.item.status, 'approved');
  const pub = imports.publishApproved(up.item.id, 'Xu (Owner)', 'Owner');
  assert.strictEqual(pub.published, 1);
  const storefront = catalog.list({}, 'store');
  assert.strictEqual(storefront.items.length, 1);
  assert.strictEqual(storefront.items[0].status, 'published');
  assert.strictEqual(storefront.items[0].price, 19.99);
});

check('storefront search / filter / sort work on real (published) data', () => {
  assert.strictEqual(catalog.list({ q: 'organizer' }, 'store').items.length, 1);
  assert.strictEqual(catalog.list({ q: 'nothing-matches' }, 'store').state, 'no_results');
  assert.strictEqual(catalog.list({ category: 'Interior' }, 'store').items.length, 0);
  assert.strictEqual(catalog.list({ category: 'Storage' }, 'store').items.length, 1);
  assert.strictEqual(catalog.list({ minPrice: '20' }, 'store').items.length, 0);
});

check('sensitive actions are written to the audit log', () => {
  const log = db.get('auditLog');
  assert.ok(log.some(e => e.action === 'publish_product'));
  assert.ok(log.some(e => e.action === 'approve_import'));
  assert.ok(log.some(e => e.action === 'create_product'));
});

check('no real credentials are present in seed data', () => {
  const s = db.load();
  assert.ok(!JSON.stringify(s).match(/sk_live|api_secret|BEGIN PRIVATE KEY/i));
  assert.strictEqual(s.connections.payments.status, 'not_connected');
});

// Restore honest empty state for the delivered prototype.
db.resetToSeed();
const failed = results.filter(r => !r.ok);
console.log(JSON.stringify({ ran: results.length, passed: results.length - failed.length, failed, results, resetToSeed: true }, null, 2));
process.exit(failed.length ? 1 : 0);
