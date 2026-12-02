/* CHENHE AUTO operations workspace SPA. Prototype UI over the local API. */
(function () {
  'use strict';
  const content = document.getElementById('adminContent');
  const crumb = document.getElementById('crumb');
  const sideNav = document.getElementById('sideNav');
  const toast = document.getElementById('toast');

  const GROUPS = [
    { label: 'Workspace', items: [['Overview', '▦']] },
    { label: 'Catalog', items: [['Products', '▤'], ['Imports', '⇧'], ['Inventory', '▥'], ['Purchasing', '⇩']] },
    { label: 'Commerce', items: [['Orders', '▧'], ['Customers', '♙'], ['Marketing', '✳'], ['Analytics', '⌁']] },
    { label: 'Content', items: [['Content', '◫']] },
    { label: 'Channels', items: [['Channels', '⌘'], ['Automations', '↻']] },
    { label: 'Settings', items: [['Settings', '⚙'], ['Permissions', '⚿']] }
  ];
  const FIELD_KEYS = ['', 'title', 'sku', 'category', 'price', 'compareAtPrice', 'cost', 'onHand', 'variant', 'useCase', 'fitment', 'image', 'description', 'seoTitle', 'seoDescription'];
  const wizard = { jobId: null, job: null, csv: '', step: 'upload' };
  let currentModule = 'Overview';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => n === null || n === undefined || n === '' ? '—' : '$' + Number(n).toFixed(2);
  const dt = s => s ? new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  function notify(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(notify.t); notify.t = setTimeout(() => toast.classList.remove('show'), 3600); }
  async function api(path, opts) {
    const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...(opts || {}) });
    let d = {}; try { d = await r.json(); } catch { d = { error: 'Unexpected response' }; }
    return { status: r.status, data: d };
  }
  const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
  const patch = (path, body) => api(path, { method: 'PATCH', body: JSON.stringify(body || {}) });
  function badge(text, kind) { return `<span class="badge ${kind ? 'badge-' + kind : ''}">${esc(text)}</span>`; }
  function panel(title, sub, body, extra) { return `<section class="panel"><div class="panel-head"><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${extra || ''}</div>${body}</section>`; }
  function titleRow(eyebrow, title, sub, actions) {
    return `<div class="admin-title-row"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><div class="title-actions">${actions || ''}</div></div>`;
  }
  function metricCards(items) {
    return `<div class="metrics">${items.map(([l, v, n]) => `<div class="metric"><div class="metric-label">${esc(l)}</div><div class="metric-value">${esc(v)}</div><div class="metric-note">${esc(n)}</div></div>`).join('')}</div>`;
  }
  function table(columns, rows, emptyMsg) {
    if (!rows.length) return `<div class="table-empty"><b>Nothing here yet</b>${esc(emptyMsg || 'Data appears once a source is connected and approved.')}</div>`;
    const head = `<thead><tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
    const body = rows.map(r => `<tr>${r.map((c, i) => `<td class="${i === 0 ? 'cell-title' : ''}">${c}</td>`).join('')}</tr>`).join('');
    return `<div style="overflow-x:auto"><table class="data-table">${head}<tbody>${body}</tbody></table></div>`;
  }
  function connectionCards(connections) {
    const keys = Object.keys(connections || {});
    if (!keys.length) return '';
    return `<div class="conn-grid">${keys.map(k => {
      const c = connections[k];
      return `<div class="conn-card"><h3>${esc(k.replace(/([A-Z])/g, ' $1'))}</h3><p>${esc(c.configHint || 'No configuration hint available.')}</p>${badge(c.status === 'not_connected' ? 'Not connected' : c.status, c.status === 'not_connected' ? 'not' : 'ok')}</div>`;
    }).join('')}</div>`;
  }
  function policy(text) { return `<div class="policy-box"><b>Prototype boundary.</b> ${esc(text)}</div>`; }

  /* ---------- Overview ---------- */
  function overview(d) {
    const setup = d.setup.map((s, i) => `<div class="setup-item ${s.done ? 'done' : ''}"><span class="setup-num">${s.done ? '✓' : i + 1}</span><div><b>${esc(s.label)}</b><p>${esc(s.note)}</p></div></div>`).join('');
    const todos = d.todos.map(t => `<div class="setup-item"><span class="setup-num">${t.count}</span><div><b>${esc(t.label)}</b><p>Route: ${esc(t.route)}</p></div><a class="btn btn-quiet btn-sm" href="#/${esc(t.route)}">Open →</a></div>`).join('');
    const activity = d.recentActivity.length
      ? d.recentActivity.map(a => `<div class="audit-row"><time>${esc(dt(a.at))}</time><b>${esc(a.action)}</b><span>${esc(a.target)}</span><span class="muted">${esc(a.role)}</span></div>`).join('')
      : `<div class="table-empty"><b>No activity yet</b>Changes, approvals and publishing will be recorded here.</div>`;
    return titleRow('Store overview', 'Good day.', 'Prototype workspace. All figures are blank until real data sources are connected.', `<a class="btn btn-dark" href="#/Products">＋ Add product</a>`)
      + metricCards(d.metrics.map(m => [m.label, m.value, m.note]))
      + `<div class="grid-2">${panel('Sales over time', d.trend.message, `<div class="trend-empty"><div><b>Good things take a first order.</b>${esc(d.trend.message)}</div></div>`)}
        ${panel('Store setup', `${d.setupDone} of ${d.setupTotal} complete`, `<div class="progress-line"><i style="width:${Math.round(d.setupDone / d.setupTotal * 100)}%"></i></div><div class="setup-list">${setup}</div>`)}</div>`
      + `<div class="grid-2-even">${panel('To do', 'Items that need attention', `<div class="setup-list">${todos}</div>`)}
        ${panel('Recent activity', 'Audit trail preview', `<div class="panel-body">${activity}</div>`)}</div>`
      + panel('Connections', 'External services required before launch', `<div class="panel-body">${connectionCards(d.connections)}</div>`);
  }

  /* ---------- Products ---------- */
  function products(d) {
    const rows = d.items.map(p => [
      `<a href="#/Products?focus=${esc(p.id)}">${esc(p.title)}</a>`,
      badge(p.status, p.status === 'published' ? 'ok' : 'draft'),
      p.price === null ? '—' : money(p.price),
      esc(p.category), p.hasStockData ? String(p.stock) : 'Not connected',
      esc(p.variantCount + ' option(s)'), esc(dt(p.updatedAt)),
      `<button class="btn btn-quiet btn-sm" data-status="${esc(p.id)}">Status</button> <button class="btn btn-quiet btn-sm" data-price="${esc(p.id)}">Price</button>`
    ]);
    const form = `<section class="panel inline-form" id="newProduct"><h2>New product (saved as draft)</h2><p class="small muted" style="margin-bottom:18px">Creating a product never publishes it. Publishing requires an approved human review record.</p>
      <form id="productForm"><div class="form-grid">
      <div class="form-row"><label>Title *</label><input name="title" type="text" required placeholder="Approved product name"></div>
      <div class="form-row"><label>SKU *</label><input name="sku" type="text" required placeholder="Unique SKU"></div>
      <div class="form-row"><label>Category *</label><select name="category"><option>Interior</option><option>Care &amp; Clean</option><option>Storage</option></select></div>
      <div class="form-row"><label>Price (USD) *</label><input name="price" type="number" min="0" step="0.01" required placeholder="0.00"></div>
      <div class="form-row"><label>Variant</label><input name="variant" type="text" placeholder="e.g. Black / Default"></div>
      <div class="form-row"><label>Stock on hand</label><input name="onHand" type="number" min="0" placeholder="Leave empty if not connected"></div>
      <div class="form-row full"><label>Description</label><textarea name="description" placeholder="Approved copy only — no unverified claims"></textarea></div>
      <div class="form-row"><label>SEO title</label><input name="seoTitle" type="text"></div>
      <div class="form-row"><label>SEO description</label><input name="seoDescription" type="text"></div>
      </div><button class="btn btn-dark" type="submit">Save draft</button> <span class="check-note" id="productMsg" style="margin-left:12px"></span></form></section>`;
    return titleRow('Catalog management', 'Products', 'Products, variants, pricing, status and channel readiness.', `<a class="btn btn-outline" href="#/Imports">⇧ Import products</a><button class="btn btn-dark" id="focusForm">＋ Add product</button>`)
      + metricCards([['All products', String(d.catalogCount), 'Including drafts'], ['Published', String(d.publishedCount), 'Live on storefront'], ['Drafts', String(d.catalogCount - d.publishedCount), 'Need review'], ['Storefront state', d.state === 'empty_catalog' ? 'Empty' : d.state === 'no_results' ? 'No results' : 'OK', 'No fabricated data']])
      + form
      + panel('Product list', 'Search, filter and manage catalog records', `<div class="table-toolbar"><input type="search" id="productSearch" placeholder="⌕ Search products"><select id="statusFilter"><option value="">All statuses</option><option>draft</option><option>pending_review</option><option>published</option><option>archived</option></select></div>${table(['Product', 'Status', 'Price', 'Category', 'Stock', 'Variants', 'Updated', 'Actions'], rows, 'No products yet. Create a draft above or run an approved import.')}<div class="table-foot"><span>${d.total} record(s)</span><span>Prototype catalog</span></div>`);
  }

  /* ---------- Import wizard ---------- */
  function importsPage(jobs) {
    const flow = ['upload', 'map', 'validate', 'draft', 'review', 'publish'];
    const activeIdx = Math.max(0, flow.indexOf(wizard.step));
    const steps = `<div class="wizard-steps">${flow.map((s, i) => `<div class="wizard-step ${i === activeIdx ? 'active' : i < activeIdx ? 'done' : ''}">${i + 1}. ${esc(s.toUpperCase())}</div>`).join('')}</div>`;
    let body = '';
    if (wizard.step === 'upload') {
      body = `<div class="panel wizard-panel"><h2>1 · Upload a product feed</h2><p>Paste CSV data or use the field template. Uploading does not create any products, and no sample products are preloaded.</p>
        <div class="form-row"><label>CSV content</label><textarea id="csvInput" style="min-height:150px;font-family:monospace;font-size:12px" placeholder="title,sku,category,price&#10;...">${esc(wizard.csv)}</textarea></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-dark" id="uploadBtn">Upload &amp; continue →</button><a class="btn btn-outline" href="/api/admin/imports/template.csv">Download field template (headers only)</a></div></div>`;
    } else if (wizard.job) {
      const j = wizard.job;
      if (wizard.step === 'map') {
        const selects = j.headers.map(h => `<div class="map-row"><span title="${esc(h)}">${esc(h)}</span>→<select data-map="${esc(h)}">${FIELD_KEYS.map(k => `<option value="${k}" ${j.fieldMap[h] === k ? 'selected' : ''}>${esc(k || '— ignore —')}</option>`).join('')}</select></div>`).join('');
        body = `<div class="panel wizard-panel"><h2>2 · Map fields</h2><p>Map each source column to a target field. Suggestions are illustrative; confirm against the authorised feed before trusting them.</p><div class="map-grid">${selects}</div><button class="btn btn-dark" id="mapBtn">Save mapping &amp; continue →</button></div>`;
      } else if (wizard.step === 'validate') {
        const errs = (j.errors || []).map(e => `<div class="error-row"><b>Row ${e.row}</b><span>${esc(e.field)}</span><span>${esc(e.message)}</span></div>`).join('') || '<div class="error-row"><b>—</b><span>No blocking errors</span></div>';
        const warns = (j.warnings || []).slice(0, 8).map(w => `<div class="error-row"><b>Row ${w.row}</b><span>${esc(w.field)}</span><span>${esc(w.message)}</span></div>`).join('');
        body = `<div class="panel wizard-panel"><h2>3 · Validate rows</h2><p>Required fields, SKU uniqueness, price, category and stock are checked. Invalid rows never become drafts.</p>
          <div class="stat-inline"><span><b>${j.rowCount || (j.rawRows || []).length}</b> rows</span><span><b>${j.validCount ?? '—'}</b> valid</span><span><b>${(j.errors || []).length}</b> errors</span><span><b>${(j.warnings || []).length}</b> warnings</span></div>
          <div class="error-list">${errs}</div>${warns ? `<div class="error-list">${warns}</div>` : ''}
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px"><button class="btn btn-outline" id="revalidateBtn">↻ Re-run validation</button><button class="btn btn-dark" id="draftBtn">Save valid rows as drafts →</button></div></div>`;
      } else if (wizard.step === 'draft') {
        body = `<div class="panel wizard-panel"><h2>4 · Drafts created</h2><p>Only valid rows were saved as drafts. Nothing is published automatically.</p>
          <div class="stat-inline"><span><b>${j.draftedCount ?? 0}</b> draft product(s)</span><span><b>${(j.errors || []).length}</b> blocked row(s)</span></div>
          ${policy('Every draft needs a human review record before it can be published. Agents cannot approve.')}
          <button class="btn btn-dark" id="gotoReview">Go to human review →</button></div>`;
      } else if (wizard.step === 'review' || wizard.step === 'publish') {
        body = `<div class="panel wizard-panel"><h2>${wizard.step === 'review' ? '5' : '6'} · Human review &amp; publish</h2><p>Approve or reject each imported draft. Only approved records can be published, and only by a human.</p>
          <div id="wizardQueue"></div><div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn btn-dark" id="publishBtn">Publish approved products →</button><a class="btn btn-outline" href="#/Automations">Open Automations ↗</a></div></div>`;
      }
    }
    const history = table(['Job', 'Source', 'Rows', 'Status', 'Created'], jobs.map(j => [esc(j.fileName), esc(j.source), String(j.rowCount || 0), badge(j.status, j.status === 'published' ? 'ok' : 'draft'), esc(dt(j.createdAt))]), 'No import jobs have run.');
    return titleRow('Catalog import', 'Import pipeline', 'Upload → field mapping → validation → drafts → human review → human publish.', `<button class="btn btn-outline" id="resetWizard">New import</button>`)
      + policy('Agents and channel adapters can prepare drafts only. Publishing, price changes, refunds, order cancellations and stock adjustments require a human.')
      + steps + body
      + panel('Import task history', 'All jobs in this workspace', history);
  }

  /* ---------- generic modules ---------- */
  function generic(name, d) {
    const rows = (d.rows || []).map(r => {
      if (name === 'Content') return [`<a href="#/Content">${esc(r.slug)}</a>`, esc(r.title), badge(r.status, r.status === 'template' ? 'not' : 'draft'), r.legalReviewRequired ? 'Required' : '—', esc(r.slug)];
      if (name === 'Channels') return [esc(r.name), badge(r.status, r.status === 'not_connected' ? 'not' : 'ok'), esc(r.lastSyncAt ? dt(r.lastSyncAt) : '—'), String((r.syncLogs || []).length)];
      if (name === 'Permissions') return [esc(r.name), esc(Object.keys(r.permissions || {}).join(', ')), esc(Object.values(r.permissions || {}).flat().join(', '))];
      if (name === 'Automations') return [esc(r.fileName || r.id), esc(r.source || r.type || '—'), String(r.rowCount || 0), badge(r.status, r.status === 'published' ? 'ok' : 'draft'), esc(dt(r.createdAt))];
      return [esc(r.id || r.number || r.name || r.sku || '—'), esc(r.status || '—'), '—', '—', esc(dt(r.createdAt))];
    });
    return titleRow(d.group || 'Workspace', name, d.desc || '', `<button class="btn btn-outline" id="configureBtn">Configure →</button>`)
      + (d.emptyMessage ? policy(d.emptyMessage) : '')
      + metricCards([['Records', String((d.rows || []).length), 'Live workspace data'], ['Data source', Object.keys(d.connections || {}).length ? Object.values(d.connections).every(c => c.status === 'not_connected') ? 'Not connected' : 'Partial' : 'Local', 'No fabricated figures'], ['Mode', 'Read-only', 'Prototype surface'], ['Real transactions', 'Disabled', 'No payments, refunds or stock moves']])
      + panel(d.title || name, 'Module framework and records', table(d.columns || ['Field', 'Value'], rows, d.emptyMessage || 'Nothing here yet.'))
      + panel('Connections & configuration', 'Services required to activate this module', `<div class="panel-body">${connectionCards(d.connections)}${Object.keys(d.connections || {}).length ? '' : '<p class="small muted">This module uses local workspace data only. No external connection is required for its framework.</p>'}</div>`);
  }

  /* ---------- Automations ---------- */
  function automations(d) {
    const q = (d.reviewQueue || []).map(r => `<div class="review-row"><div><b>${esc(r.title || r.productId)}</b><small>${esc(r.action)} · ${esc(r.sku || '')} · ${money(r.price)} · requested by ${esc(r.requestedBy)}</small></div>
      <div class="review-actions">${badge(r.status, r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'not' : 'draft')}
      ${r.status === 'pending' ? `<button class="btn btn-outline btn-sm" data-review="${esc(r.id)}" data-decision="rejected">Reject</button><button class="btn btn-dark btn-sm" data-review="${esc(r.id)}" data-decision="approved">Approve</button>` : ''}</div></div>`).join('');
    const tasks = (d.agentTasks || []).map(t => `<div class="review-row"><div><b>${esc(t.type)}</b><small>${esc(t.note || 'No note')} · ${esc(dt(t.createdAt))}</small></div>${badge(t.status, 'draft')}</div>`).join('');
    return titleRow('Channels & automation', 'Automations', 'Import task history, failed retries, agent queue and human approvals.', `<button class="btn btn-outline" id="queueTask">＋ Queue agent task</button><a class="btn btn-dark" href="#/Imports">⇧ New import</a>`)
      + policy(d.policy)
      + metricCards([['Import jobs', String(d.importSummary.jobs), 'All time'], ['Pending review', String(d.pendingReview), 'Requires a human'], ['Approved', String(d.approved), 'Awaiting publish'], ['Drafts', String(d.importSummary.drafts), 'Not on storefront']])
      + `<div class="grid-2-even">${panel('Human review queue', 'Approve or reject imported drafts', `<div class="panel-body">${q || '<div class="table-empty"><b>No items to review</b>Imported drafts will appear here.</div>'}<div style="margin-top:16px"><button class="btn btn-dark" id="publishAll">Publish approved products →</button></div></div>`)}
        ${panel('Agent task queue', 'Read-only preparation tasks', `<div class="panel-body">${tasks || '<div class="table-empty"><b>No queued tasks</b>Agents can prepare drafts but never publish.</div>'}<div class="policy-box" style="margin-top:16px"><b>Agent may:</b> ${esc(d.agentMay.join(', '))}<br><b>Agent may not:</b> ${esc(d.agentMayNot.join(', '))}</div></div>`)}</div>`
      + panel('Import task history', `${d.jobs.length} job(s)`, table(['Job', 'Source', 'Rows', 'Status', 'Created'], d.jobs.map(j => [esc(j.fileName), esc(j.source), String(j.rowCount || 0), badge(j.status, j.status === 'published' ? 'ok' : 'draft'), esc(dt(j.createdAt))]), 'No imports yet.'));
  }

  /* ---------- Settings / Permissions / Channels ---------- */
  function settingsPage(d) {
    const s = d.settings;
    return titleRow('Store setup', 'Settings', 'Currency, market, shipping, tax, payments, SEO and contact.', `<button class="btn btn-dark" id="saveSettings">Save changes</button>`)
      + policy(d.secretsPolicy)
      + metricCards([['Currency', s.currency, 'Storefront default'], ['Market', s.market, 'Regional setting'], ['Payments', 'Not connected', 'Checkout demo-only'], ['Shipping', 'Not configured', 'No rates or promises shown']])
      + `<div class="panel inline-form"><h2>Store configuration</h2><form id="settingsForm"><div class="form-grid">
        <div class="form-row"><label>SEO title</label><input name="seoTitle" value="${esc(s.seo.title)}"></div>
        <div class="form-row"><label>SEO description</label><input name="seoDescription" value="${esc(s.seo.description)}"></div>
        <div class="form-row"><label>TikTok URL</label><input name="tiktok" value="${esc(s.social.tiktok)}" placeholder="Not configured"></div>
        <div class="form-row"><label>Instagram URL</label><input name="instagram" value="${esc(s.social.instagram)}" placeholder="Not configured"></div>
        <div class="form-row full"><label>Public contact email</label><input name="contactEmail" value="${esc(s.contact.email)}" placeholder="Unconfirmed — do not publish"><p class="check-note">No public contact address is displayed until confirmed.</p></div>
        </div><span class="check-note" id="settingsMsg"></span></form></div>`
      + panel('External connections', 'All services are unconnected in this prototype', `<div class="panel-body">${connectionCards(d.connections)}</div>`);
  }
  function permissionsPage(d) {
    const rows = d.roles.map(r => `<tr><td class="cell-title">${esc(r.name)}</td><td>${esc(Object.keys(r.permissions || {}).join(', '))}</td><td>${esc(Object.values(r.permissions || {}).flat().map(x => x).join(', '))}</td></tr>`).join('');
    const log = d.auditLog.map(a => `<div class="audit-row"><time>${esc(dt(a.at))}</time><b>${esc(a.action)}</b><span>${esc(a.target)}</span><span class="muted">${esc(a.actor)} · ${esc(a.role)}</span></div>`).join('');
    return titleRow('Access control', 'Permissions & audit', 'Role matrix, sensitive actions and the audit trail.', '')
      + policy(d.policy)
      + metricCards([['Roles', String(d.roles.length), 'Owner → Viewer'], ['Sensitive actions', String(d.sensitiveActions.length), 'All logged'], ['Audit entries', String(d.auditLog.length), 'Local prototype log'], ['Credentials', 'Backend only', 'Never in frontend code']])
      + `<div class="grid-2-even">${panel('Role matrix', 'View / edit / export / approve by module', `<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Role</th><th>Modules</th><th>Permissions</th></tr></thead><tbody>${rows}</tbody></table></div>`)}
        ${panel('Sensitive actions', 'Logged with actor, role, before/after and reason', `<div class="panel-body">${d.sensitiveActions.map(a => badge(a, 'not')).join(' ')}</div>`)}</div>`
      + panel('Audit log', `${d.auditLog.length} recorded event(s)`, `<div class="panel-body">${log || '<div class="table-empty"><b>No events yet</b>Publishing, price changes and approvals will be recorded here.</div>'}</div>`);
  }
  function channelsPage(d) {
    const rows = d.channels.map(c => [esc(c.name), badge(c.status, c.status === 'not_connected' ? 'not' : 'ok'), esc(c.lastSyncAt ? dt(c.lastSyncAt) : '—'), String((c.syncLogs || []).length)]);
    const a = d.adapterStatus;
    return titleRow('Sales channels', 'Channels', 'Authorization status, sync logs, field mapping and errors.', '')
      + policy('No channel is authorised. The adapter layer exposes its contract but makes zero external API calls.')
      + metricCards([['Channels', String(d.channels.length), 'Configured entries'], ['Connected', String(d.channels.filter(c => c.status !== 'not_connected' && c.status !== 'prototype').length), 'Authorised connections'], ['Sync runs', '0', 'No external calls'], ['Adapter status', a.status, 'Reserved']])
      + panel('Channel list', 'Storefront and marketplace connections', table(['Channel', 'Status', 'Last sync', 'Log entries'], rows, 'No channels.'))
      + panel('Dianxiaomi adapter contract', `${a.adapter} · ${a.version}`, `<div class="panel-body"><p class="small muted">${esc(a.note)}</p>
        <div class="stat-inline"><span><b>Allowed</b> ${esc(a.allowedOperations.join(', '))}</span><span><b>Forbidden</b> ${esc(a.forbiddenOperations.join(', '))}</span></div>
        <h3 style="font-size:13px;margin:14px 0 8px">Example field mapping (illustrative)</h3><div class="map-grid">${Object.entries(a.exampleFieldMap).slice(0, 8).map(([k, v]) => `<div class="map-row"><span>${esc(k)}</span>→<span>${esc(v)}</span></div>`).join('')}</div>
        <h3 style="font-size:13px;margin:14px 0 8px">Default flow</h3><p class="small muted">${esc(a.defaultFlow.join(' → '))}</p></div>`);
  }

  /* ---------- rendering / events ---------- */
  function setNav() {
    sideNav.innerHTML = GROUPS.map(g => `<div class="side-label">${esc(g.label)}</div>` + g.items.map(([id, ico]) => `<a href="#/${esc(id)}" data-view="${esc(id)}" class="${currentModule === id ? 'selected' : ''}"><span class="ico">${ico}</span>${esc(id)}</a>`).join('')).join('');
  }
  async function render() {
    const name = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'Overview';
    currentModule = GROUPS.flatMap(g => g.items.map(i => i[0])).includes(name) ? name : 'Overview';
    crumb.textContent = currentModule;
    document.getElementById('connectionChip').textContent = 'Services not connected';
    setNav();
    content.innerHTML = `<div class="table-empty"><b>Loading ${esc(currentModule)}…</b>Reading the local workspace.</div>`;
    let html;
    try {
      if (currentModule === 'Overview') html = overview((await api('/api/admin/overview')).data);
      else if (currentModule === 'Products') {
        const q = new URLSearchParams(location.hash.split('?')[1] || '');
        html = products((await api('/api/admin/products?' + q.toString())).data);
      }
      else if (currentModule === 'Imports') html = importsPage(((await api('/api/admin/imports')).data.jobs) || []);
      else if (currentModule === 'Automations') html = automations((await api('/api/admin/automations')).data);
      else if (currentModule === 'Settings') html = settingsPage((await api('/api/admin/settings')).data);
      else if (currentModule === 'Permissions') html = permissionsPage((await api('/api/admin/permissions')).data);
      else if (currentModule === 'Channels') html = channelsPage((await api('/api/admin/channels')).data);
      else html = generic(currentModule, (await api('/api/admin/module/' + encodeURIComponent(currentModule))).data);
    } catch (e) { html = `<div class="table-empty"><b>Could not load module</b>${esc(e.message)}</div>`; }
    content.innerHTML = html;
    bind();
  }
  async function refreshJob() {
    if (!wizard.jobId) return;
    const { data } = await api('/api/admin/imports/' + wizard.jobId);
    wizard.job = data.item || null;
  }
  function reviewQueueHTML(items) {
    if (!items.length) return '<div class="table-empty"><b>No items to review</b>Import drafts to populate the queue.</div>';
    return items.map(r => `<div class="review-row"><div><b>${esc(r.title || r.productId)}</b><small>${esc(r.sku || '')} · ${money(r.price)} · ${esc(r.action)}</small></div><div class="review-actions">${badge(r.status, r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'not' : 'draft')}${r.status === 'pending' ? `<button class="btn btn-dark btn-sm" data-review="${esc(r.id)}" data-decision="approved">Approve</button><button class="btn btn-outline btn-sm" data-review="${esc(r.id)}" data-decision="rejected">Reject</button>` : ''}</div></div>`).join('');
  }
  function bind() {
    document.querySelectorAll('[data-review]').forEach(b => b.onclick = async () => {
      const { data } = await post('/api/admin/review/' + b.dataset.review, { decision: b.dataset.decision, actor: 'Xu (Owner)', role: 'Owner' });
      notify(data.error || `Review ${b.dataset.decision}.`);
      render();
    });
    const publishAll = document.getElementById('publishAll');
    if (publishAll) publishAll.onclick = async () => {
      const { data: j } = await api('/api/admin/imports');
      for (const job of (j.jobs || [])) {
        const { data } = await post(`/api/admin/imports/${job.id}/publish`, { actor: 'Xu (Owner)', role: 'Owner' });
        if (data.published) notify(`Published ${data.published} approved product(s).`);
      }
      render();
    };
    const queueTask = document.getElementById('queueTask');
    if (queueTask) queueTask.onclick = async () => { const { data } = await post('/api/admin/agent/task', { type: 'prepare_import', note: 'Queued from workspace UI' }); notify(data.error || 'Agent task queued (draft preparation only).'); render(); };
    const focusForm = document.getElementById('focusForm');
    if (focusForm) focusForm.onclick = () => { document.getElementById('newProduct').scrollIntoView({ behavior: 'smooth' }); document.querySelector('#productForm [name=title]').focus(); };
    const productForm = document.getElementById('productForm');
    if (productForm) productForm.onsubmit = async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(productForm).entries());
      body.actor = 'Xu (Owner)'; body.role = 'Owner';
      const { data } = await post('/api/admin/products', body);
      const msg = document.getElementById('productMsg');
      msg.textContent = data.error || `Draft created: ${data.item.title}. Not published.`;
      if (!data.error) productForm.reset();
      setTimeout(render, 900);
    };
    document.querySelectorAll('[data-status]').forEach(b => b.onclick = async () => {
      const next = prompt('Set status to (draft / pending_review / published / archived):', 'pending_review');
      if (!next) return;
      const { data } = await patch('/api/admin/products/' + b.dataset.status + '/status', { status: next, actor: 'Xu (Owner)', role: 'Owner' });
      notify(data.error || `Status → ${next}.`); render();
    });
    document.querySelectorAll('[data-price]').forEach(b => b.onclick = async () => {
      const next = prompt('New price (USD):', '19.99');
      if (!next) return;
      const { data } = await patch('/api/admin/products/' + b.dataset.price + '/price', { price: Number(next), actor: 'Xu (Owner)', role: 'Owner' });
      notify(data.error || 'Price updated and written to the audit log.'); render();
    });
    const configureBtn = document.getElementById('configureBtn');
    if (configureBtn) configureBtn.onclick = () => notify('This module is a read-only prototype. Configuration requires an authorised service connection.');
    const settingsForm = document.getElementById('settingsForm');
    const saveSettings = document.getElementById('saveSettings');
    if (saveSettings) saveSettings.onclick = async () => {
      const f = new FormData(settingsForm);
      const { data } = await patch('/api/admin/settings', {
        actor: 'Xu (Owner)', role: 'Owner',
        seo: { title: f.get('seoTitle'), description: f.get('seoDescription') },
        social: { tiktok: f.get('tiktok'), instagram: f.get('instagram') },
        contact: { email: f.get('contactEmail'), note: 'Public contact not confirmed' }
      });
      notify(data.error || 'Settings saved and logged.'); render();
    };
    const resetWizard = document.getElementById('resetWizard');
    if (resetWizard) resetWizard.onclick = () => { Object.assign(wizard, { jobId: null, job: null, csv: '', step: 'upload' }); render(); };
    const uploadBtn = document.getElementById('uploadBtn');
    if (uploadBtn) uploadBtn.onclick = async () => {
      wizard.csv = document.getElementById('csvInput').value;
      const { data } = await post('/api/admin/imports', { csv: wizard.csv, fileName: 'pasted-feed.csv', source: 'csv' });
      if (data.error) return notify(data.error);
      wizard.jobId = data.item.id; wizard.job = data.item; wizard.step = 'map'; render();
    };
    const mapBtn = document.getElementById('mapBtn');
    if (mapBtn) mapBtn.onclick = async () => {
      const fieldMap = {};
      document.querySelectorAll('[data-map]').forEach(s => { fieldMap[s.dataset.map] = s.value; });
      const { data } = await post(`/api/admin/imports/${wizard.jobId}/map`, { fieldMap });
      if (data.error) return notify(data.error);
      wizard.job = data.item;
      const v = await post(`/api/admin/imports/${wizard.jobId}/validate`, {});
      wizard.job = v.data.item; wizard.step = 'validate'; render();
    };
    const revalidateBtn = document.getElementById('revalidateBtn');
    if (revalidateBtn) revalidateBtn.onclick = async () => { const { data } = await post(`/api/admin/imports/${wizard.jobId}/validate`, {}); wizard.job = data.item; render(); };
    const draftBtn = document.getElementById('draftBtn');
    if (draftBtn) draftBtn.onclick = async () => {
      const { data } = await post(`/api/admin/imports/${wizard.jobId}/drafts`, { actor: 'Import pipeline' });
      if (data.error) return notify(data.error);
      await refreshJob(); wizard.step = 'draft'; render();
    };
    const gotoReview = document.getElementById('gotoReview');
    if (gotoReview) gotoReview.onclick = () => { wizard.step = 'review'; render(); };
    const publishBtn = document.getElementById('publishBtn');
    if (publishBtn) publishBtn.onclick = async () => {
      const { data } = await post(`/api/admin/imports/${wizard.jobId}/publish`, { actor: 'Xu (Owner)', role: 'Owner' });
      notify(data.error || `Published ${data.published} approved product(s); ${data.blocked} still blocked pending review.`);
      wizard.step = 'publish'; await refreshJob(); render();
    };
    if (currentModule === 'Imports' && (wizard.step === 'review' || wizard.step === 'publish')) {
      (async () => {
        const { data } = await api('/api/admin/review-queue');
        const box = document.getElementById('wizardQueue');
        if (box) {
          box.innerHTML = reviewQueueHTML((data.queue || []).filter(r => r.jobId === wizard.jobId));
          box.querySelectorAll('[data-review]').forEach(b => b.onclick = async () => {
            await post('/api/admin/review/' + b.dataset.review, { decision: b.dataset.decision, actor: 'Xu (Owner)', role: 'Owner' });
            render();
          });
        }
      })();
    }
    const productSearch = document.getElementById('productSearch');
    const statusFilter = document.getElementById('statusFilter');
    if (productSearch) productSearch.onchange = () => { location.hash = '#/Products?q=' + encodeURIComponent(productSearch.value); };
    if (statusFilter) statusFilter.onchange = () => { location.hash = '#/Products?status=' + encodeURIComponent(statusFilter.value); };
  }

  document.getElementById('adminMenuBtn').onclick = () => document.getElementById('adminSidebar').classList.toggle('open');
  sideNav.addEventListener('click', e => { if (e.target.closest('a')) document.getElementById('adminSidebar').classList.remove('open'); });
  document.getElementById('roleBtn').onclick = () => notify('Active role: Owner (prototype). Changing roles requires an identity service.');
  window.addEventListener('hashchange', render);
  render();
})();
