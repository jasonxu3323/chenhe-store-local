'use strict';
/**
 * Product feed contract + validation + field mapping.
 * This is the single source of truth for what a product row must look like.
 * No sample products are generated here. An empty catalog stays empty.
 */
const CATEGORIES = ['Interior', 'Care & Clean', 'Storage'];
const USE_CASES = ['Daily tidy', 'Deep clean', 'Road trip', 'Pet friendly', 'Family car'];
const STATUSES = ['draft', 'pending_review', 'published', 'archived'];

const PRODUCT_FIELDS = [
  { key: 'title', label: 'Product title', required: true, type: 'string', hint: 'Concise, customer-facing name. Avoid long supply-chain keyword strings.' },
  { key: 'sku', label: 'SKU', required: true, type: 'string', hint: 'Unique per variant.' },
  { key: 'category', label: 'Category', required: true, type: 'enum', values: CATEGORIES },
  { key: 'price', label: 'Price (USD)', required: true, type: 'number', min: 0 },
  { key: 'compareAtPrice', label: 'Compare-at price', required: false, type: 'number|null', hint: 'Only when a REAL promotion exists. Null otherwise.' },
  { key: 'cost', label: 'Unit cost (USD)', required: false, type: 'number|null' },
  { key: 'onHand', label: 'Stock on hand', required: false, type: 'integer|null', hint: 'Leave empty until a warehouse source is connected.' },
  { key: 'variant', label: 'Variant / option', required: false, type: 'string' },
  { key: 'useCase', label: 'Use case', required: false, type: 'enum', values: USE_CASES },
  { key: 'fitment', label: 'Vehicle fitment', required: false, type: 'string', hint: 'Only for fitment-specific items. Must NOT block universal products.' },
  { key: 'image', label: 'Image URL', required: false, type: 'string', hint: 'Own approved brand/product asset only.' },
  { key: 'description', label: 'Description', required: false, type: 'string', hint: 'No unverified claims, ratings, or review text.' },
  { key: 'seoTitle', label: 'SEO title', required: false, type: 'string' },
  { key: 'seoDescription', label: 'SEO description', required: false, type: 'string' },
  { key: 'status', label: 'Status', required: false, type: 'enum', values: STATUSES, hint: 'Imported rows are ALWAYS forced to draft.' }
];

/** Example mapping only. Real Dianxiaomi field names must be confirmed against the authorised API. */
const DIANXIAOMI_EXAMPLE_MAP = {
  '商品名称': 'title', '商品编码': 'sku', 'SKU': 'sku', '售价': 'price',
  '价格': 'price', '类目': 'category', '库存': 'onHand', '成本价': 'cost',
  '商品描述': 'description', '图片链接': 'image', '规格': 'variant'
};

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') {
      if (quoted && src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(c => c !== '')) rows.push(row);
  if (!rows.length) return { headers: [], rows: [], error: 'Empty file' };
  return { headers: rows[0], rows: rows.slice(1).map(r => Object.fromEntries(rows[0].map((h, i) => [h, r[i] || '']))) };
}

function normalizeCategory(value) {
  const v = String(value || '').trim().toLowerCase();
  if (CATEGORIES.some(c => c.toLowerCase() === v)) return CATEGORIES.find(c => c.toLowerCase() === v);
  if (/interior|protect|trim|seat/.test(v)) return 'Interior';
  if (/care|clean|wash|detail/.test(v)) return 'Care & Clean';
  if (/storage|organiz|trunk|cargo/.test(v)) return 'Storage';
  return '';
}

/** Validate one mapped row. Returns { errors:[], warnings:[], clean:{} }. */
function validateRow(mapped, existingSkus) {
  const errors = [], warnings = [];
  const clean = {};
  const title = String(mapped.title || '').trim();
  const sku = String(mapped.sku || '').trim();
  const priceRaw = mapped.price === undefined ? '' : String(mapped.price).trim();
  const price = Number(priceRaw.replace(/[^0-9.\-]/g, ''));

  if (!title) errors.push({ field: 'title', message: 'Product title is required.' });
  else if (title.length > 140) warnings.push({ field: 'title', message: 'Title is very long. Consider a shorter customer-facing name.' });
  if (!sku) errors.push({ field: 'sku', message: 'SKU is required.' });
  else if (existingSkus.has(sku)) errors.push({ field: 'sku', message: `SKU "${sku}" already exists.` });
  if (priceRaw === '' || !Number.isFinite(price) || price < 0) errors.push({ field: 'price', message: 'Price must be a non-negative number.' });

  const category = normalizeCategory(mapped.category);
  if (!category) errors.push({ field: 'category', message: `Category must map to one of: ${CATEGORIES.join(', ')}.` });

  let compareAtPrice = null;
  if (mapped.compareAtPrice !== undefined && String(mapped.compareAtPrice).trim() !== '') {
    const c = Number(String(mapped.compareAtPrice).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(c) || c <= price) warnings.push({ field: 'compareAtPrice', message: 'Compare-at price ignored: no verified promotion.' });
    else compareAtPrice = c;
  }

  let onHand = null;
  if (mapped.onHand !== undefined && String(mapped.onHand).trim() !== '') {
    const n = Number(String(mapped.onHand).replace(/[^0-9\-]/g, ''));
    if (!Number.isInteger(n) || n < 0) errors.push({ field: 'onHand', message: 'Stock must be a non-negative integer.' });
    else onHand = n;
  }

  if (mapped.image && !/^https?:\/\//i.test(String(mapped.image)) && !/^\/assets\//.test(String(mapped.image))) {
    warnings.push({ field: 'image', message: 'Image is not a valid URL. It will be left empty until an approved asset is attached.' });
  }

  Object.assign(clean, {
    title, sku, category, price,
    compareAtPrice, cost: mapped.cost === '' || mapped.cost === undefined ? null : Number(String(mapped.cost).replace(/[^0-9.]/g, '')) || null,
    onHand, variant: String(mapped.variant || '').trim(),
    useCase: USE_CASES.includes(mapped.useCase) ? mapped.useCase : '',
    fitment: String(mapped.fitment || '').trim(),
    image: /^https?:\/\//i.test(String(mapped.image || '')) || /^\/assets\//.test(String(mapped.image || '')) ? String(mapped.image) : '',
    description: String(mapped.description || '').trim(),
    seoTitle: String(mapped.seoTitle || '').trim(), seoDescription: String(mapped.seoDescription || '').trim(),
    status: 'draft'
  });
  return { errors, warnings, clean };
}

function applyMapping(rawRow, fieldMap) {
  const out = {};
  for (const [source, target] of Object.entries(fieldMap)) {
    if (!target) continue;
    if (rawRow[source] !== undefined) out[target] = rawRow[source];
  }
  return out;
}

function suggestMapping(headers) {
  const map = {};
  for (const h of headers) {
    const key = String(h).trim();
    if (DIANXIAOMI_EXAMPLE_MAP[key]) map[key] = DIANXIAOMI_EXAMPLE_MAP[key];
    else {
      const lower = key.toLowerCase();
      if (/title|name|名称/.test(lower)) map[key] = 'title';
      else if (/sku|code|编码/.test(lower)) map[key] = 'sku';
      else if (/price|售价|价格/.test(lower)) map[key] = 'price';
      else if (/categor|类目|分类/.test(lower)) map[key] = 'category';
      else if (/stock|qty|库存/.test(lower)) map[key] = 'onHand';
      else if (/image|img|图片/.test(lower)) map[key] = 'image';
      else if (/desc|描述/.test(lower)) map[key] = 'description';
      else map[key] = '';
    }
  }
  return map;
}

module.exports = {
  CATEGORIES, USE_CASES, STATUSES, PRODUCT_FIELDS, DIANXIAOMI_EXAMPLE_MAP,
  parseCSV, normalizeCategory, validateRow, applyMapping, suggestMapping
};
