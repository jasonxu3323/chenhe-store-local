'use strict';
/**
 * Prototype persistence layer. No external database, no ORM, no dependencies.
 * All writes go to server/data/store.json. Schema is documented in docs/信息架构与数据模型.md.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SEED = path.join(__dirname, 'data', 'seed.json');
const LIVE = path.join(__dirname, 'data', 'store.json');

const SCHEMA = {
  products: 'array', orders: 'array', customers: 'array', inventory: 'array',
  suppliers: 'array', purchaseOrders: 'array', discounts: 'array', campaigns: 'array',
  pages: 'array', importJobs: 'array', reviewQueue: 'array', agentTasks: 'array',
  auditLog: 'array', channels: 'array', roles: 'array',
  settings: 'object', connections: 'object', meta: 'object'
};

let state = null;

function now() { return new Date().toISOString(); }
function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function load() {
  if (state) return state;
  if (!fs.existsSync(LIVE)) {
    fs.mkdirSync(path.dirname(LIVE), { recursive: true });
    fs.copyFileSync(SEED, LIVE);
  }
  try {
    state = JSON.parse(fs.readFileSync(LIVE, 'utf8'));
  } catch (err) {
    // Never silently fabricate operational data on a corrupt store.
    throw new Error(`store.json is unreadable (${err.message}). Restore from seed.json manually; no data was invented.`);
  }
  for (const [key, type] of Object.entries(SCHEMA)) {
    if (type === 'array' && !Array.isArray(state[key])) state[key] = [];
    if (type === 'object' && (!state[key] || typeof state[key] !== 'object')) state[key] = {};
  }
  return state;
}

function save() {
  load();
  const tmp = LIVE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, LIVE);
  return state;
}

function get(collection) {
  const s = load();
  return Array.isArray(s[collection]) ? s[collection] : s[collection];
}

function insert(collection, record) {
  const s = load();
  const item = { ...record, id: record.id || uid(collection.slice(0, 4)), createdAt: record.createdAt || now() };
  s[collection].push(item);
  save();
  return item;
}

function update(collection, id, patch) {
  const s = load();
  const idx = s[collection].findIndex(r => r.id === id);
  if (idx === -1) return null;
  const before = JSON.parse(JSON.stringify(s[collection][idx]));
  s[collection][idx] = { ...s[collection][idx], ...patch, updatedAt: now() };
  save();
  return { record: s[collection][idx], before };
}

function remove(collection, id) {
  const s = load();
  const idx = s[collection].findIndex(r => r.id === id);
  if (idx === -1) return false;
  s[collection].splice(idx, 1);
  save();
  return true;
}

function audit(actor, role, action, target, before, after, reason) {
  const s = load();
  const entry = {
    id: uid('aud'), actor: actor || 'workspace-user', role: role || 'Owner',
    action, target, before: before === undefined ? null : before,
    after: after === undefined ? null : after, reason: reason || '', at: now()
  };
  s.auditLog.unshift(entry);
  save();
  return entry;
}

/** Sensitive operations require a human review record. Agents cannot call this with role='agent'. */
function requireHuman(role, action) {
  if (String(role || '').toLowerCase() === 'agent') {
    return { allowed: false, reason: `Agent may not perform "${action}". Human review is required.` };
  }
  return { allowed: true };
}

function resetToSeed() {
  fs.copyFileSync(SEED, LIVE);
  state = null;
  return load();
}

function fileInfo() {
  return { path: LIVE, exists: fs.existsSync(LIVE), bytes: fs.existsSync(LIVE) ? fs.statSync(LIVE).size : 0 };
}

module.exports = { load, save, get, insert, update, remove, audit, requireHuman, resetToSeed, uid, now, fileInfo, SCHEMA, ROOT };
