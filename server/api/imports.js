'use strict';
/** Import pipeline: upload → map → validate → draft → human review → human publish. */
const db = require('../db');
const fm = require('../adapters/field-map');
const catalog = require('./catalog');

function job(id) { return db.get('importJobs').find(j => j.id === id); }

function upload(payload) {
  const parsed = fm.parseCSV(payload.csv || '');
  if (parsed.error || !parsed.headers.length) return { error: parsed.error || 'CSV has no header row.' };
  const rec = db.insert('importJobs', {
    source: String(payload.source || 'csv'), fileName: String(payload.fileName || 'upload.csv'),
    headers: parsed.headers, rawRows: parsed.rows,
    fieldMap: fm.suggestMapping(parsed.headers), errors: [], warnings: [],
    status: 'uploaded', rowCount: parsed.rows.length
  });
  db.audit('workspace-user', 'Owner', 'import_upload', rec.id, null, { rows: parsed.rows.length }, 'No product data created at this step.');
  return { item: rec };
}

function mapFields(id, fieldMap) {
  const j = job(id); if (!j) return { error: 'Import job not found.' };
  const cleaned = {};
  for (const [k, v] of Object.entries(fieldMap || {})) if (fm.PRODUCT_FIELDS.some(f => f.key === v)) cleaned[k] = v;
  const res = db.update('importJobs', id, { fieldMap: cleaned, status: 'mapped' });
  return { item: res.record };
}

function validate(id) {
  const j = job(id); if (!j) return { error: 'Import job not found.' };
  const existing = new Set(db.get('products').flatMap(p => (p.variants || []).map(v => v.sku)));
  const results = [], errors = [], warnings = [];
  j.rawRows.forEach((row, i) => {
    const mapped = fm.applyMapping(row, j.fieldMap);
    const v = fm.validateRow(mapped, existing);
    v.errors.forEach(e => errors.push({ row: i + 2, ...e }));
    v.warnings.forEach(w => warnings.push({ row: i + 2, ...w }));
    results.push({ row: i + 2, raw: row, mapped: v.clean, valid: v.errors.length === 0, warnings: v.warnings.length });
    if (v.errors.length === 0 && v.clean.sku) existing.add(v.clean.sku);
  });
  const res = db.update('importJobs', id, { validation: results, errors, warnings, status: 'validated', validCount: results.filter(r => r.valid).length });
  db.audit('workspace-user', 'Owner', 'import_validate', id, null, { valid: res.record.validCount, errors: errors.length }, 'Validation only; no products created.');
  return { item: res.record };
}

function createDrafts(id, actor = 'workspace-user') {
  const j = job(id); if (!j) return { error: 'Import job not found.' };
  if (j.status !== 'validated') return { error: 'Validate the job first.' };
  const created = [];
  (j.validation || []).filter(r => r.valid).forEach(r => {
    const m = r.mapped;
    const out = catalog.create({
      title: m.title, sku: m.sku, category: m.category, price: m.price,
      compareAtPrice: m.compareAtPrice, cost: m.cost, onHand: m.onHand,
      variant: m.variant, useCase: m.useCase, fitment: m.fitment,
      image: m.image, description: m.description, seoTitle: m.seoTitle, seoDescription: m.seoDescription
    }, actor);
    if (out.item) {
      created.push(out.item.id);
      db.insert('reviewQueue', {
        jobId: id, productId: out.item.id, action: 'publish_product',
        title: m.title, sku: m.sku, price: m.price,
        requestedBy: 'import-pipeline', status: 'pending', note: 'Imported draft. A human must review before publishing.'
      });
    }
  });
  const res = db.update('importJobs', id, { status: 'drafted', createdProductIds: created, draftedCount: created.length });
  db.audit(actor, 'Import pipeline', 'import_create_drafts', id, null, { drafts: created.length }, 'Drafts only. Publishing is blocked until human approval.');
  return { item: res.record, created: created.length };
}

function review(queueId, decision, actor = 'workspace-user', role = 'Owner') {
  const q = db.get('reviewQueue').find(x => x.id === queueId);
  if (!q) return { error: 'Review item not found.' };
  if (role.toLowerCase() === 'agent') return { error: 'Agents cannot approve or reject. Human review required.' };
  if (!['approved', 'rejected'].includes(decision)) return { error: 'Decision must be approved or rejected.' };
  const res = db.update('reviewQueue', queueId, { status: decision, decidedBy: actor, decidedAt: db.now() });
  db.audit(actor, role, decision === 'approved' ? 'approve_import' : 'reject_import', q.productId, { status: q.status }, { status: decision }, `Import ${q.jobId} / ${q.title}`);
  return { item: res.record };
}

function publishApproved(id, actor = 'workspace-user', role = 'Owner') {
  const j = job(id); if (!j) return { error: 'Import job not found.' };
  const approvedIds = db.get('reviewQueue').filter(q => q.jobId === id && q.status === 'approved').map(q => q.productId);
  const done = [];
  for (const pid of approvedIds) {
    const out = catalog.setStatus(pid, 'published', actor, role);
    if (out.item) done.push(pid);
  }
  const res = db.update('importJobs', id, { status: done.length ? 'published' : 'drafted', publishedCount: done.length });
  return { item: res.record, published: done.length, blocked: (j.createdProductIds || []).length - done.length };
}

function templateCSV() {
  return fm.PRODUCT_FIELDS.filter(f => f.required).map(f => f.key).join(',') + '\n';
}

function summary() {
  const s = db.load();
  return {
    jobs: s.importJobs.length,
    drafts: s.products.filter(p => p.status === 'draft').length,
    pendingReview: s.reviewQueue.filter(q => q.status === 'pending').length,
    approved: s.reviewQueue.filter(q => q.status === 'approved').length,
    flow: ['upload', 'map', 'validate', 'draft', 'human_review', 'human_publish']
  };
}

module.exports = { job, upload, mapFields, validate, createDrafts, review, publishApproved, templateCSV, summary };
