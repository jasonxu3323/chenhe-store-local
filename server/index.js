'use strict';
/**
 * CHENHE AUTO prototype server — Node.js built-ins only.
 * Localhost only. No real payments, no external calls, no public deployment.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const db = require('./db');
const catalog = require('./api/catalog');
const imports = require('./api/imports');
const operations = require('./api/operations');
const agent = require('./adapters/agent');
const dianxiaomi = require('./adapters/dianxiaomi');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const DEMO_MODE = process.env.DEMO_MODE !== 'false';
const PUBLIC = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8'
};

function json(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Prototype-Stage': 'not-live'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', c => { buf += c; if (buf.length > 2_000_000) req.destroy(); });
    req.on('end', () => {
      if (!buf) return resolve({});
      try { resolve(JSON.parse(buf)); } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  const full = path.join(PUBLIC, rel);
  if (!full.startsWith(PUBLIC)) return json(res, 403, { error: 'Forbidden' });
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      // SPA fallback for hash-free deep links
      const fallback = rel.startsWith('/admin') ? 'admin.html' : 'index.html';
      return fs.readFile(path.join(PUBLIC, fallback), (e2, data) => {
        if (e2) return json(res, 404, { error: 'Not found' });
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
        res.end(data);
      });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(full).pipe(res);
  });
}

/** Routes. Anything unmatched returns a structured 404 instead of HTML. */
async function api(req, res, url) {
  const p = url.pathname;
  const q = Object.fromEntries(url.searchParams.entries());
  const method = req.method.toUpperCase();
  const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readBody(req) : {};

  // ---- Health / meta ----
  if (p === '/api/health') return json(res, 200, { ok: true, stage: 'prototype', live: false, demoMode: DEMO_MODE, dataFile: db.fileInfo().bytes, node: process.version });
  if (p === '/api/store/meta') {
    const s = db.load();
    return json(res, 200, { brand: s.meta.brand, market: s.meta.market, locale: s.meta.locale, currency: s.settings.currency, live: s.meta.live, connections: s.connections, menus: s.settings.menus, homeModules: s.settings.homeModules });
  }

  // ---- Storefront ----
  if (p === '/api/store/products' && method === 'GET') return json(res, 200, catalog.list(q, 'store'));
  let m;
  if ((m = p.match(/^\/api\/store\/product\/([\w-]+)$/)) && method === 'GET') {
    const item = db.get('products').find(x => x.id === m[1] && x.status === 'published');
    return item ? json(res, 200, { item: catalog.publicView(item) }) : json(res, 404, { error: 'Product not found or not published', state: 'empty_catalog' });
  }
  // Hard-disabled: no personal data, no orders, no payments are ever stored.
  if (p === '/api/store/newsletter' && method === 'POST') {
    return json(res, 451, { status: 'not_connected', stored: false, message: 'Email service is not connected. Your address was NOT stored and no subscription was created.' });
  }
  if (p === '/api/store/checkout' && method === 'POST') {
    return json(res, 451, { status: 'demo_only', stored: false, message: 'Checkout is a demo. No order, address, or payment information was collected.' });
  }
  if (p === '/api/store/order-lookup' && method === 'POST') {
    return json(res, 451, { status: 'not_connected', stored: false, message: 'Order service is not connected. No lookup was performed.' });
  }

  // ---- Admin: local prototype reset (demo mode only) ----
  if (p === '/api/admin/reset-demo' && method === 'POST' && DEMO_MODE) {
    db.resetToSeed();
    return json(res, 200, { ok: true, message: 'Prototype data reset to the empty seed state.' });
  }

  // ---- Admin: overview & modules ----
  if (p === '/api/admin/overview') return json(res, 200, operations.overview());
  if ((m = p.match(/^\/api\/admin\/module\/([\w-]+)$/))) {
    const out = operations.moduleView(decodeURIComponent(m[1]));
    return json(res, out.error ? 400 : 200, out);
  }
  if (p === '/api/admin/settings') {
    if (method === 'GET') return json(res, 200, operations.settings());
    if (method === 'PATCH') return json(res, 200, operations.updateSettings(body, body.actor, body.role));
  }
  if (p === '/api/admin/permissions') return json(res, 200, operations.permissions());
  if (p === '/api/admin/channels') return json(res, 200, operations.channels());
  if (p === '/api/admin/automations') return json(res, 200, operations.automations());
  if (p === '/api/admin/adapters/dianxiaomi') return json(res, 200, dianxiaomi.status());
  if (p === '/api/admin/connections') return json(res, 200, db.load().connections);

  // ---- Admin: catalog ----
  if (p === '/api/admin/products') {
    if (method === 'GET') return json(res, 200, catalog.list(q, 'admin'));
    if (method === 'POST') { const out = catalog.create(body, body.actor, body.role); return json(res, out.error ? 400 : 201, out); }
  }
  if ((m = p.match(/^\/api\/admin\/products\/([\w-]+)\/status$/)) && method === 'PATCH') {
    const out = catalog.setStatus(m[1], body.status, body.actor, body.role);
    return json(res, out.error ? 400 : 200, out);
  }
  if ((m = p.match(/^\/api\/admin\/products\/([\w-]+)\/price$/)) && method === 'PATCH') {
    const out = catalog.updatePrice(m[1], body.price, body.actor, body.role);
    return json(res, out.error ? 400 : 200, out);
  }

  // ---- Admin: import pipeline ----
  if (p === '/api/admin/imports/template.csv') {
    res.writeHead(200, { 'Content-Type': MIME['.csv'], 'Content-Disposition': 'attachment; filename="chenhe-product-template.csv"' });
    return res.end(imports.templateCSV());
  }
  if (p === '/api/admin/imports') {
    if (method === 'GET') return json(res, 200, { jobs: db.get('importJobs'), summary: imports.summary() });
    if (method === 'POST') { const out = imports.upload(body); return json(res, out.error ? 400 : 201, out); }
  }
  if ((m = p.match(/^\/api\/admin\/imports\/([\w-]+)$/)) && method === 'GET') {
    const j = imports.job(m[1]); return j ? json(res, 200, { item: j }) : json(res, 404, { error: 'Job not found' });
  }
  if ((m = p.match(/^\/api\/admin\/imports\/([\w-]+)\/map$/)) && method === 'POST') {
    const out = imports.mapFields(m[1], body.fieldMap); return json(res, out.error ? 400 : 200, out);
  }
  if ((m = p.match(/^\/api\/admin\/imports\/([\w-]+)\/validate$/)) && method === 'POST') {
    const out = imports.validate(m[1]); return json(res, out.error ? 400 : 200, out);
  }
  if ((m = p.match(/^\/api\/admin\/imports\/([\w-]+)\/drafts$/)) && method === 'POST') {
    const out = imports.createDrafts(m[1], body.actor); return json(res, out.error ? 400 : 200, out);
  }
  if ((m = p.match(/^\/api\/admin\/imports\/([\w-]+)\/publish$/)) && method === 'POST') {
    const out = imports.publishApproved(m[1], body.actor, body.role); return json(res, out.error ? 400 : 200, out);
  }
  if ((m = p.match(/^\/api\/admin\/review\/([\w-]+)$/)) && method === 'POST') {
    const out = imports.review(m[1], body.decision, body.actor, body.role); return json(res, out.error ? 400 : 200, out);
  }
  if (p === '/api/admin/review-queue') return json(res, 200, { queue: db.get('reviewQueue') });
  if (p === '/api/admin/audit') return json(res, 200, { log: db.get('auditLog') });

  // ---- Admin: agent ----
  if (p === '/api/admin/agent/summary') return json(res, 200, agent.summary());
  if (p === '/api/admin/agent/task' && method === 'POST') return json(res, 201, { item: agent.queueTask(body.type, body.note) });
  if (p === '/api/admin/agent/assert' && method === 'POST') return json(res, 200, agent.assertAllowed(body.action, body.role));

  return json(res, 404, { error: 'No such API route', path: p });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (url.pathname.startsWith('/api/')) {
    try { await api(req, res, url); }
    catch (err) { json(res, 500, { error: err.message, state: 'server_error' }); }
    return;
  }
  serveStatic(req, res, url.pathname);
});

db.load();
server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  CHENHE AUTO — local prototype (NOT LIVE)');
  console.log(`  Storefront : http://${HOST}:${PORT}/`);
  console.log(`  Operations : http://${HOST}:${PORT}/admin`);
  console.log(`  Data file  : ${db.fileInfo().path}`);
  console.log(`  Demo mode  : ${DEMO_MODE}  (checkout / newsletter / order lookup hard-disabled)`);
  console.log('');
});
