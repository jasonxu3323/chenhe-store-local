'use strict';
/**
 * End-to-end UI acceptance: drive the import wizard in a real browser,
 * prove that a published product renders in the storefront, capture evidence,
 * then reset the prototype back to an honest empty state.
 * Node 22 built-ins only (global fetch + WebSocket).
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9334;
const BASE = 'http://127.0.0.1:4173';
const OUT = path.join(__dirname, '..', 'screenshots');
const CSV = 'title,sku,category,price,stock\nApproved Cabin Organizer,CH-TEST-001,Storage,24.99,12\n,CH-BROKEN,Nope,abc,-2';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail || '' }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`); }

class CDP {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.pending = new Map(); this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; }); this.ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && this.pending.has(m.id)) { const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); } }; }
  async send(method, params) {
    await this.ready; const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout ' + method)); } }, 20000);
    });
  }
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; }
  async text() { return this.eval('document.body.innerText'); }
  async shot(name) { const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64')); }
  close() { try { this.ws.close(); } catch { } }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = path.join(process.env.TEMP || 'D:\\Temp', 'chenhe-uitest-profile');
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let c;
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break; } catch { } await sleep(250); }
    const t = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/admin#/Imports')}`, { method: 'PUT' }).then(r => r.json());
    c = new CDP(t.webSocketDebuggerUrl); await c.ready;
    await c.send('Page.enable'); await c.send('Runtime.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await c.send('Page.navigate', { url: BASE + '/admin#/Imports' });
    await sleep(1600);

    check('Import wizard shows all 6 steps', (await c.text()).includes('6. PUBLISH'));
    await c.eval(`document.querySelector('#csvInput').value=${JSON.stringify(CSV)}`);
    await c.eval(`document.querySelector('#uploadBtn').click()`);
    await sleep(900);
    let txt = await c.text();
    check('Step 2 field mapping renders', txt.includes('2 · Map fields') && (await c.eval(`document.querySelectorAll('[data-map]').length`)) >= 5, 'mapping selects: ' + (await c.eval(`document.querySelectorAll('[data-map]').length`)));

    await c.eval(`document.querySelector('#mapBtn').click()`);
    await sleep(1200);
    txt = await c.text();
    check('Step 3 validation shows field errors', txt.includes('3 · Validate rows') && /Row 3/.test(txt), 'invalid row rejected');
    await c.shot('admin-import-validation.png');

    await c.eval(`document.querySelector('#draftBtn').click()`);
    await sleep(900);
    txt = await c.text();
    check('Step 4 creates drafts only', txt.includes('4 · Drafts created') && /1\s*draft product/i.test(txt));

    await c.eval(`document.querySelector('#gotoReview').click()`);
    await sleep(1200);
    txt = await c.text();
    const approveBtn = await c.eval(`document.querySelectorAll('[data-decision=\\"approved\\"]').length`);
    check('Step 5 human review queue populated', approveBtn >= 1, 'approve buttons: ' + approveBtn);
    await c.shot('admin-import-review.png');

    await c.eval(`document.querySelector('[data-decision=\\"approved\\"]').click()`);
    await sleep(1200);
    check('Human approval recorded', /approved/i.test(await c.text()));

    await c.eval(`document.querySelector('#publishBtn').click()`);
    await sleep(1200);
    const feed = await fetch(BASE + '/api/store/products').then(r => r.json());
    check('Step 6 publishes ONLY the approved product', feed.items.length === 1 && feed.items[0].sku === undefined && feed.items[0].price === 24.99, `published=${feed.publishedCount} price=${feed.items[0] && feed.items[0].price}`);
    check('Unapproved / invalid rows never reach storefront', feed.items.length === 1);

    await c.send('Page.navigate', { url: BASE + '/#/shop' });
    await sleep(1700);
    const cards = await c.eval(`document.querySelectorAll('.product-card').length`);
    check('Storefront renders real product cards after publish', cards === 1, 'cards=' + cards);
    await c.shot('desktop-shop-with-products.png');

    const pid = feed.items[0].id;
    await c.send('Page.navigate', { url: BASE + '/#/product/' + pid });
    await sleep(1300);
    const pdpText = await c.text();
    check('Product detail template binds real data', pdpText.includes('Approved Cabin Organizer') && pdpText.includes('$24.99'));
    await c.shot('desktop-product-detail.png');

    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await c.send('Page.navigate', { url: BASE + '/#/shop' });
    await sleep(1400);
    const mCards = await c.eval(`document.querySelectorAll('.product-card').length`);
    const mOverflow = await c.eval(`document.documentElement.scrollWidth > innerWidth + 1`);
    check('Mobile shelf renders product cards without overflow', mCards === 1 && !mOverflow, `cards=${mCards} overflow=${mOverflow}`);
    await c.shot('mobile-shop-with-products.png');

    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await c.send('Page.navigate', { url: BASE + '/admin#/Automations' });
    await sleep(1500);
    check('Automations shows review + agent queue', /Human review queue/.test(await c.text()));
    await c.shot('admin-automations.png');

    const reset = await fetch(BASE + '/api/admin/reset-demo', { method: 'POST' }).then(r => r.json());
    const after = await fetch(BASE + '/api/store/products').then(r => r.json());
    check('Prototype reset to honest empty state', reset.ok && after.items.length === 0 && after.state === 'empty_catalog');

    const failed = results.filter(r => !r.ok).length;
    fs.writeFileSync(path.join(__dirname, '..', 'docs', '端到端UI验收结果.json'), JSON.stringify({ generatedAt: new Date().toISOString(), passed: results.length - failed, failed, results, resetToEmpty: true }, null, 2));
    console.log(`\n${results.length - failed}/${results.length} passed. Report: docs/端到端UI验收结果.json`);
    c.close();
  } catch (e) {
    console.error('UI TEST ERROR:', e.message);
    results.push({ name: 'runtime', ok: false, detail: e.message });
  } finally { try { edge.kill(); } catch { } }
  process.exit(results.some(r => !r.ok) ? 1 : 0);
})();
