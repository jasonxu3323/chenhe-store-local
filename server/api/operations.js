'use strict';
/** Aggregate read models for the operations workspace. All metrics stay honest when empty. */
const db = require('../db');
const catalog = require('./catalog');
const imports = require('./imports');
const agent = require('../adapters/agent');

const MODULES = {
  Orders: { group: 'Commerce', title: 'Orders & fulfillment', desc: 'Order list, payment status, fulfillment, shipping, cancellation and returns.', empty: 'No orders. Checkout is not connected — this workspace cannot create real orders.', connections: ['payments', 'shipping', 'orderService'] },
  Inventory: { group: 'Catalog', title: 'Inventory', desc: 'Multi-location stock, available / reserved units, low-stock alerts, adjustments and movement log.', empty: 'No inventory records. Connect a warehouse or ERP source first.', connections: ['shipping'] },
  Purchasing: { group: 'Catalog', title: 'Purchasing', desc: 'Suppliers, purchase orders, receiving, stock adjustments and counts.', empty: 'No suppliers or purchase orders.', connections: [] },
  Customers: { group: 'Commerce', title: 'Customers', desc: 'Customer directory, order history, segments and tags.', empty: 'No customer records. No personal data is collected in the prototype.', connections: ['identity', 'orderService'] },
  Marketing: { group: 'Commerce', title: 'Marketing', desc: 'Discounts, campaigns, email connection, TikTok links and UTM attribution.', empty: 'No campaigns or discount codes.', connections: ['email'] },
  Analytics: { group: 'Commerce', title: 'Analytics', desc: 'Sales, sessions, conversion and acquisition reports.', empty: 'No analytics data. No traffic source is connected.', connections: ['analytics'] },
  Content: { group: 'Content', title: 'Content & store settings', desc: 'Home modules, navigation menus, pages and guides.', empty: '', connections: [] },
  Channels: { group: 'Channels', title: 'Sales channels', desc: 'Channel authorization, sync logs, field mapping and errors.', empty: '', connections: [] },
  Automations: { group: 'Channels', title: 'Automations', desc: 'Import task history, failed retries, agent queue and the human review queue.', empty: '', connections: [] },
  Settings: { group: 'Settings', title: 'Store settings', desc: 'Shipping, tax, currency, payments, SEO, social links and contact.', empty: '', connections: ['payments', 'shipping', 'tax'] },
  Permissions: { group: 'Settings', title: 'Permissions & audit', desc: 'Role matrix, sensitive-action log and backend secret policy.', empty: '', connections: [] }
};

function overview() {
  const s = db.load();
  const published = s.products.filter(p => p.status === 'published').length;
  const setup = [
    { key: 'brand', label: 'Confirm brand assets', done: false, note: 'Web-ready mark is a redraw; awaiting brand sign-off.' },
    { key: 'catalog', label: 'Add approved products', done: published > 0, note: `${s.products.length} draft(s), ${published} published.` },
    { key: 'shipping', label: 'Configure shipping & tax', done: false, note: 'Not connected. No rate or threshold is displayed on the storefront.' },
    { key: 'payments', label: 'Connect payments', done: false, note: 'Not connected. Checkout is demo-only.' },
    { key: 'review', label: 'Legal & policy review, then launch', done: false, note: 'Policy pages are templates pending review.' }
  ];
  return {
    stage: s.meta.stage, live: s.meta.live, currency: s.settings.currency, market: s.settings.market,
    metrics: [
      { label: 'Net sales', value: '—', note: 'Analytics not connected' },
      { label: 'Orders', value: String(s.orders.length), note: 'No order service connected' },
      { label: 'Conversion rate', value: '—', note: 'Analytics not connected' },
      { label: 'Sessions', value: '—', note: 'Analytics not connected' }
    ],
    trend: { state: 'empty', message: 'Sales trend appears after analytics and a real order source are connected.' },
    todos: [
      { label: 'Products awaiting human review', count: s.reviewQueue.filter(q => q.status === 'pending').length, route: 'Automations' },
      { label: 'Import jobs in progress', count: s.importJobs.filter(j => !['published'].includes(j.status)).length, route: 'Imports' },
      { label: 'Unconnected services', count: Object.values(s.connections).filter(c => c.status === 'not_connected').length, route: 'Settings' }
    ],
    recentActivity: s.auditLog.slice(0, 8),
    setup, setupDone: setup.filter(x => x.done).length, setupTotal: setup.length,
    connections: s.connections
  };
}

function moduleView(name) {
  const m = MODULES[name];
  const s = db.load();
  if (!m) return { error: `Unknown module: ${name}` };
  const connections = Object.fromEntries(m.connections.map(k => [k, s.connections[k] || { status: 'not_connected' }]));
  const data = {
    Orders: { rows: s.orders, columns: ['Order', 'Customer', 'Payment', 'Fulfillment', 'Total'] },
    Inventory: { rows: s.inventory, columns: ['SKU', 'Location', 'On hand', 'Reserved', 'Available'] },
    Purchasing: { rows: s.purchaseOrders, columns: ['PO', 'Supplier', 'Status', 'Units', 'Expected'] },
    Customers: { rows: s.customers, columns: ['Customer', 'Email', 'Orders', 'Tags', 'Created'] },
    Marketing: { rows: s.discounts, columns: ['Code', 'Type', 'Value', 'Status', 'Window'] },
    Analytics: { rows: [], columns: ['Metric', 'Value', 'Source'] },
    Content: { rows: s.pages, columns: ['Page', 'Title', 'Status', 'Legal review', 'Slug'] },
    Channels: { rows: s.channels, columns: ['Channel', 'Status', 'Last sync', 'Logs'] },
    Automations: { rows: s.importJobs, columns: ['Job', 'Source', 'Rows', 'Status', 'Created'] },
    Settings: { rows: [], columns: ['Setting', 'Value', 'State'] },
    Permissions: { rows: s.roles, columns: ['Role', 'Modules', 'Permissions'] }
  }[name] || { rows: [], columns: [] };
  return {
    name, group: m.group, title: m.title, desc: m.desc,
    rows: data.rows, columns: data.columns,
    emptyMessage: m.empty || (data.rows.length ? '' : 'Nothing here yet.'),
    connections, readOnly: true,
    note: 'Prototype surface only. No real transaction, payment, refund, or stock movement is executed.'
  };
}

function settings() {
  const s = db.load();
  return { settings: s.settings, connections: s.connections, secretsPolicy: 'API keys and platform credentials must live in a backend secret manager. They are never written to frontend code or this repository.' };
}

function permissions() {
  const s = db.load();
  return {
    roles: s.roles, sensitiveActions: s.sensitiveActions,
    auditLog: s.auditLog,
    policy: 'Every publish, price change, refund, order cancellation and stock adjustment is logged with actor, role, before/after and reason.'
  };
}

function channels() {
  const s = db.load();
  return { channels: s.channels, adapterStatus: require('../adapters/dianxiaomi').status(), note: 'Channel authorization is not configured. No external API calls are made.' };
}

function automations() {
  const s = db.load();
  return {
    ...agent.summary(), importSummary: imports.summary(),
    jobs: s.importJobs, reviewQueue: s.reviewQueue, agentTasks: s.agentTasks,
    policy: 'Import → field mapping → validation → save as draft → HUMAN review → HUMAN publish.'
  };
}

function updateSettings(patch, actor = 'workspace-user', role = 'Owner') {
  const s = db.load();
  const allowed = ['seo', 'social', 'contact', 'homeModules'];
  const before = {};
  for (const k of allowed) {
    if (patch[k] !== undefined) { before[k] = s.settings[k]; s.settings[k] = patch[k]; }
  }
  db.save();
  db.audit(actor, role, 'update_settings', 'settings', before, patch, 'Store configuration change.');
  return { settings: s.settings };
}

module.exports = { MODULES, overview, moduleView, settings, permissions, channels, automations, updateSettings };
