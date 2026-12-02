'use strict';
/**
 * Acceptance screenshots via Chromium DevTools Protocol.
 * Headless Edge clamps --window-size to ~500px, so we override device metrics
 * to get a REAL 390px mobile viewport and measure horizontal overflow.
 * Node 22 built-ins only (global fetch + WebSocket).
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const OUT = path.join(__dirname, '..', 'screenshots');
const BASE = 'http://127.0.0.1:4173';
const SHOTS = [
  { name: 'desktop-home.png', url: BASE + '/#/', w: 1440, h: 1000 },
  { name: 'desktop-shop.png', url: BASE + '/#/shop', w: 1440, h: 1000 },
  { name: 'desktop-admin-overview.png', url: BASE + '/admin#/Overview', w: 1440, h: 1000 },
  { name: 'desktop-admin-imports.png', url: BASE + '/admin#/Imports', w: 1440, h: 1000 },
  { name: 'mobile-home.png', url: BASE + '/#/', w: 390, h: 844 },
  { name: 'mobile-shop.png', url: BASE + '/#/shop', w: 390, h: 844 },
  { name: 'mobile-admin.png', url: BASE + '/admin#/Overview', w: 390, h: 844 }
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForDevTools() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return true; } catch { }
    await sleep(250);
  }
  throw new Error('DevTools endpoint did not start');
}

class CDP {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.pending = new Map(); this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; }); this.ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && this.pending.has(m.id)) { const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); } }; }
  async send(method, params) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); } }, 20000);
    });
  }
  close() { try { this.ws.close(); } catch { } }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = path.join(process.env.TEMP || 'D:\\Temp', 'chenhe-cdp-profile');
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  const report = [];
  try {
    await waitForDevTools();
    for (const shot of SHOTS) {
      const created = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(shot.url)}`, { method: 'PUT' }).then(r => r.json());
      const c = new CDP(created.webSocketDebuggerUrl);
      await c.ready;
      await c.send('Page.enable');
      await c.send('Runtime.enable');
      await c.send('Emulation.setDeviceMetricsOverride', { width: shot.w, height: shot.h, deviceScaleFactor: 1, mobile: shot.w < 700 });
      await c.send('Page.navigate', { url: shot.url });
      await sleep(1800);
      const probe = await c.send('Runtime.evaluate', {
        expression: `JSON.stringify({innerWidth:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,title:document.title,h1:(document.querySelector('h1')||{}).textContent||'',appChildren:(document.querySelector('#app')||document.querySelector('#adminContent')||{}).children?.length||0})`,
        returnByValue: true
      });
      const m = JSON.parse(probe.result.value);
      const img = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const file = path.join(OUT, shot.name);
      fs.writeFileSync(file, Buffer.from(img.data, 'base64'));
      const entry = { file: shot.name, viewport: `${shot.w}x${shot.h}`, ...m, overflow: m.scrollWidth > m.innerWidth + 1, bytes: fs.statSync(file).size };
      report.push(entry);
      console.log(`${entry.overflow ? 'OVERFLOW' : 'OK     '} ${shot.name.padEnd(30)} viewport=${entry.viewport} scrollWidth=${m.scrollWidth} h1="${(m.h1 || '').slice(0, 34)}" appChildren=${m.appChildren}`);
      c.close();
      await fetch(`http://127.0.0.1:${PORT}/json/close/${created.id}`).catch(() => { });
      await sleep(200);
    }
    fs.writeFileSync(path.join(__dirname, '..', 'docs', '验收截图检测结果.json'), JSON.stringify({ generatedAt: new Date().toISOString(), method: 'CDP Emulation.setDeviceMetricsOverride', report }, null, 2));
    console.log('\nReport: docs/验收截图检测结果.json');
  } finally {
    try { edge.kill(); } catch { }
  }
  process.exit(report.some(r => r.overflow) ? 2 : 0);
})().catch(e => { console.error('CAPTURE FAILED:', e.message); process.exit(1); });
