'use strict';
/**
 * Agent task layer. Agents may prepare data and create DRAFTS only.
 * Every consequential action is routed to the human review queue.
 */
const db = require('../db');
const FORBIDDEN = new Set(['publish_product', 'price_change', 'stock_adjust', 'refund', 'order_cancel', 'approve_import']);

function queueTask(type, note) {
  const task = db.insert('agentTasks', {
    type, note: note || '', status: 'queued', role: 'agent',
    allowedActions: ['prepare_import', 'map_fields', 'validate_rows', 'create_draft'],
    blockedActions: [...FORBIDDEN], createdBy: 'agent'
  });
  db.audit('agent', 'Agent', 'queue_task', task.id, null, { type }, 'Agent prepared a task; no store data changed.');
  return task;
}

function assertAllowed(action, role) {
  const isAgent = String(role || '').toLowerCase() === 'agent';
  if (FORBIDDEN.has(action) && isAgent) {
    return { allowed: false, reason: `"${action}" requires human approval. Route it to the review queue.` };
  }
  if (isAgent && !['prepare_import', 'map_fields', 'validate_rows', 'create_draft'].includes(action)) {
    return { allowed: false, reason: 'Action is outside the agent allow-list.' };
  }
  // A human may perform consequential actions, but the caller must still verify
  // an approved review record (see catalog.setStatus).
  return { allowed: true, requiresApprovedReview: FORBIDDEN.has(action) };
}

function summary() {
  const s = db.load();
  return {
    queued: s.agentTasks.length,
    pendingReview: s.reviewQueue.filter(q => q.status === 'pending').length,
    policy: 'Import → map → validate → draft → HUMAN review → HUMAN publish',
    agentMay: ['prepare_import', 'map_fields', 'validate_rows', 'create_draft'],
    agentMayNot: [...FORBIDDEN]
  };
}

module.exports = { queueTask, assertAllowed, summary, FORBIDDEN };
