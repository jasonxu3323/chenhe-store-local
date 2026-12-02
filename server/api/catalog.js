'use strict';
/** Catalog API: list/search/filter/sort, create, edit, status transitions. */
const db = require('../db');
const agent = require('../adapters/agent');
const { CATEGORIES, STATUSES } = require('../adapters/field-map');

function publicView(p) {
  const variants = p.variants || [];
  const prices = variants.map(v => v.price).filter(v => Number.isFinite(v));
  return {
    id: p.id, title: p.title, handle: p.handle || p.id, category: p.category,
    description: p.description || '', image: p.image || variants[0]?.image || '',
    price: prices.length ? Math.min(...prices) : null,
    compareAtPrice: p.compareAtPrice ?? null,
    variantCount: variants.length,
    stock: variants.reduce((n, v) => n + (Number.isInteger(v.onHand) ? v.onHand : 0), 0),
    hasStockData: variants.some(v => Number.isInteger(v.onHand)),
    useCase: p.useCase || '', fitment: p.fitment || '',
    seo: p.seo || {}, status: p.status, createdAt: p.createdAt, updatedAt: p.updatedAt
  };
}

function list(query = {}, scope = 'store') {
  const all = db.get('products');
  let rows = scope === 'store' ? all.filter(p => p.status === 'published') : all;
  const q = String(query.q || '').trim().toLowerCase();
  if (q) rows = rows.filter(p => `${p.title} ${p.sku || ''} ${p.description || ''}`.toLowerCase().includes(q));
  if (query.category && CATEGORIES.includes(query.category)) rows = rows.filter(p => p.category === query.category);
  if (query.useCase) rows = rows.filter(p => p.useCase === query.useCase);
  if (query.fitment) rows = rows.filter(p => (p.fitment || '').toLowerCase().includes(String(query.fitment).toLowerCase()));
  if (query.status) rows = rows.filter(p => p.status === query.status);
  if (query.minPrice !== undefined && query.minPrice !== '') rows = rows.filter(p => publicView(p).price >= Number(query.minPrice));
  if (query.maxPrice !== undefined && query.maxPrice !== '') rows = rows.filter(p => publicView(p).price <= Number(query.maxPrice));

  const sort = query.sort || 'featured';
  const priceOf = p => { const v = publicView(p).price; return v === null ? Infinity : v; };
  if (sort === 'price_asc') rows.sort((a, b) => priceOf(a) - priceOf(b));
  else if (sort === 'price_desc') rows.sort((a, b) => priceOf(b) - priceOf(a));
  else if (sort === 'newest') rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  else rows.sort((a, b) => String(a.title).localeCompare(String(b.title)));

  const publishedTotal = all.filter(p => p.status === 'published').length;
  return {
    items: rows.map(publicView), total: rows.length,
    catalogCount: all.length, publishedCount: publishedTotal,
    filters: { categories: CATEGORIES, statuses: scope === 'admin' ? STATUSES : undefined },
    state: rows.length ? 'ok' : (publishedTotal ? 'no_results' : 'empty_catalog')
  };
}

function create(payload, actor = 'workspace-user', role = 'Owner') {
  const title = String(payload.title || '').trim();
  const sku = String(payload.sku || '').trim();
  if (!title || !sku) return { error: 'Title and SKU are required.' };
  if (db.get('products').some(p => (p.variants || []).some(v => v.sku === sku))) return { error: `SKU "${sku}" already exists.` };
  const price = Number(payload.price);
  if (!Number.isFinite(price) || price < 0) return { error: 'Price must be a non-negative number.' };
  if (!CATEGORIES.includes(payload.category)) return { error: `Category must be one of ${CATEGORIES.join(', ')}.` };

  const product = db.insert('products', {
    title, category: payload.category, description: String(payload.description || ''),
    image: String(payload.image || ''), useCase: payload.useCase || '', fitment: String(payload.fitment || ''),
    compareAtPrice: payload.compareAtPrice ? Number(payload.compareAtPrice) : null,
    seo: { title: String(payload.seoTitle || ''), description: String(payload.seoDescription || '') },
    status: 'draft', channels: {},
    variants: [{
      id: db.uid('var'), sku, price, cost: payload.cost ? Number(payload.cost) : null,
      optionValues: { Option: String(payload.variant || 'Default') },
      onHand: payload.onHand === '' || payload.onHand === undefined ? null : Number(payload.onHand),
      reserved: 0, image: String(payload.image || '')
    }]
  });
  db.audit(actor, role, 'create_product', product.id, null, { title, sku, status: 'draft' }, 'Created as draft; never auto-published.');
  return { item: publicView(product) };
}

function setStatus(id, status, actor = 'workspace-user', role = 'Owner') {
  if (!STATUSES.includes(status)) return { error: 'Invalid status.' };
  const p = db.get('products').find(x => x.id === id);
  if (!p) return { error: 'Product not found.' };
  if (status === 'published') {
    const humanGate = db.requireHuman(role, 'publish_product');
    if (!humanGate.allowed) return { error: humanGate.reason };
    const q = db.get('reviewQueue').find(r => r.productId === id && r.status === 'approved');
    if (!q) return { error: 'Publishing requires an approved human review record. Add one in Automations → Review queue.' };
  }
  const res = db.update('products', id, { status, publishedAt: status === 'published' ? db.now() : p.publishedAt || null });
  if (status === 'published' || p.status === 'published') {
    db.audit(actor, role, status === 'published' ? 'publish_product' : 'unpublish_product', id, { status: p.status }, { status }, `Status changed by ${role}.`);
  }
  return { item: publicView(res.record) };
}

function updatePrice(id, price, actor = 'workspace-user', role = 'Owner') {
  const gate = agent.assertAllowed('price_change', role);
  if (!gate.allowed) return { error: gate.reason };
  const p = db.get('products').find(x => x.id === id);
  if (!p) return { error: 'Product not found.' };
  const n = Number(price);
  if (!Number.isFinite(n) || n < 0) return { error: 'Invalid price.' };
  const before = (p.variants || [])[0]?.price;
  const variants = (p.variants || []).map((v, i) => i === 0 ? { ...v, price: n } : v);
  const res = db.update('products', id, { variants });
  db.audit(actor, role, 'price_change', id, { price: before }, { price: n }, 'Price change is a sensitive action.');
  return { item: publicView(res.record) };
}

module.exports = { list, create, setStatus, updatePrice, publicView };
