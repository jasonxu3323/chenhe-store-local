'use strict';
/**
 * Dianxiaomi (店小秘) / marketplace channel adapter — RESERVED, NOT CONNECTED.
 * Phase 1 exposes status + field mapping contract only. It never calls an external API,
 * never reads real credentials, and never publishes anything by itself.
 */
const { DIANXIAOMI_EXAMPLE_MAP, PRODUCT_FIELDS } = require('./field-map');

const CONTRACT = {
  adapter: 'dianxiaomi',
  version: '0.1-reserved',
  status: 'not_connected',
  auth: 'Requires an authorised connection. Credentials live in a backend secret manager only.',
  verifiedFieldNames: false,
  note: 'The example mapping below is illustrative. Real field names must be confirmed against the authorised API before any import is trusted.',
  exampleFieldMap: DIANXIAOMI_EXAMPLE_MAP,
  targetFields: PRODUCT_FIELDS.map(f => ({ key: f.key, required: !!f.required, type: f.type })),
  allowedOperations: ['read_catalog', 'prepare_draft_import'],
  forbiddenOperations: ['publish_product', 'price_change', 'stock_adjust', 'refund', 'order_cancel'],
  defaultFlow: ['import', 'field_mapping', 'validation', 'save_as_draft', 'human_review', 'human_approved_publish']
};

function status() {
  return { ...CONTRACT, checkedAt: new Date().toISOString() };
}

function syncLog(channel) {
  return { channel: channel || 'dianxiaomi', status: 'not_connected', entries: channel ? [] : [], message: 'No sync has run. Authorise the channel first.' };
}

module.exports = { CONTRACT, status, syncLog };
