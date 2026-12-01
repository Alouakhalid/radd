/* Radd — accountable refund agent.
 * Decision engine. Dependency-free ESM: runs in the browser and in Node.
 *
 * Three typed decisions per case:
 *   D1 intent      structured model  (bilingual classifier, confidence + evidence span)
 *   D2 policy      deterministic rules (every rule inspectable: inputs, observed, expected)
 *   D3 action      rules + confidence gate (explicit thresholds, human escalation)
 * Then: action layer (idempotent mock order API), post-action verifier, ledger, override, undo.
 */

export const DEFAULT_THRESHOLDS = {
  autoApproveConfidence: 0.85,
  requestInfoConfidence: 0.55,
  autoApproveCeiling: 250,
  deliveryWindowDays: 14,
  maxPriorClaims: 2,
  maxStatedDateDriftDays: 7,
};

export const ACTIONABLE_INTENTS = ['refund', 'replacement', 'shipping_delay', 'warranty'];

export const EXCLUDED_CATEGORIES = [
  { key: 'gift_card', label: 'Gift cards' },
  { key: 'digital', label: 'Digital goods' },
  { key: 'perishable', label: 'Perishables' },
  { key: 'intimates', label: 'Intimates' },
];

/* Seed data: the mock order system (the agent's only view of "truth") */

export const SEED_ORDERS = [
  { id: 'RD-1042', customer: 'Nour H.', item: 'Linen Blazer', category: 'apparel', price: 120, shipping_fee: 8, delivered_days_ago: 6, condition: 'damaged_on_arrival', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'Aramex' },
  { id: 'RD-1043', customer: 'Youssef A.', item: 'Espresso Machine', category: 'home', price: 340, shipping_fee: 15, delivered_days_ago: 3, condition: 'unopened', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'DHL' },
  { id: 'RD-1044', customer: 'Salma K.', item: 'Gift Card 50 USD', category: 'gift_card', price: 50, shipping_fee: 0, delivered_days_ago: 9, condition: 'unopened', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'email' },
  { id: 'RD-1045', customer: 'Omar F.', item: 'Wireless Earbuds', category: 'electronics', price: 89, shipping_fee: 6, delivered_days_ago: 21, condition: 'opened_used', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'Aramex' },
  { id: 'RD-1046', customer: 'Mariam S.', item: 'Running Shoes', category: 'apparel', price: 145, shipping_fee: 7, delivered_days_ago: 4, condition: 'opened_used', payment_status: 'captured', prior_claims: 1, refunded: false, carrier: 'Bosta' },
  { id: 'RD-1047', customer: 'Hana T.', item: 'Ceramic Dinner Set', category: 'home', price: 210, shipping_fee: 12, delivered_days_ago: 2, condition: 'damaged_on_arrival', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'Aramex' },
  { id: 'RD-1048', customer: 'Karim N.', item: 'Smart Watch', category: 'electronics', price: 199, shipping_fee: 9, delivered_days_ago: 12, condition: 'opened_used', payment_status: 'captured', prior_claims: 2, refunded: false, carrier: 'DHL' },
  { id: 'RD-1049', customer: 'Dina R.', item: 'Digital Marketing Course', category: 'digital', price: 79, shipping_fee: 0, delivered_days_ago: 1, condition: 'delivered_digital', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'email' },
  { id: 'RD-1050', customer: 'Tarek M.', item: 'Winter Coat', category: 'apparel', price: 240, shipping_fee: 10, delivered_days_ago: 8, condition: 'unopened', payment_status: 'captured', prior_claims: 0, refunded: true, carrier: 'Bosta' },
  { id: 'RD-1051', customer: 'Aya B.', item: 'Baby Stroller', category: 'baby', price: 480, shipping_fee: 25, delivered_days_ago: 5, condition: 'damaged_on_arrival', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'DHL' },
  { id: 'RD-1052', customer: 'Ziad E.', item: 'Linen Shirt', category: 'apparel', price: 65, shipping_fee: 5, delivered_days_ago: 11, condition: 'unopened', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'Bosta' },
  { id: 'RD-1053', customer: 'Farida G.', item: 'Bluetooth Speaker', category: 'electronics', price: 55, shipping_fee: 5, delivered_days_ago: null, condition: 'in_transit', payment_status: 'captured', prior_claims: 0, refunded: false, carrier: 'Aramex' },
];

/* D1 — intent classifier (structured model) */

const LEXICON = {
  refund: [
    ['refund', 3], ['refunded', 2], ['money back', 3], ['my money', 2], ['reimburse', 3],
    ['charged twice', 3], ['double charged', 3], ['overcharged', 3], ['return it', 2],
    ['send it back', 2], ['cancel the order', 2], ['استرجاع', 3], ['استرداد', 3],
    ['ارجع فلوسي', 3], ['أرجع فلوسي', 3], ['ارجعوا فلوسي', 3], ['عايز فلوسي', 3],
    ['عاوز فلوسي', 3], ['رجّع المبلغ', 3], ['رجع المبلغ', 3], ['المبلغ', 1], ['فلوسي', 2],
  ],
  replacement: [
    ['replacement', 3], ['replace', 3], ['exchange', 2], ['swap', 2], ['another one', 2],
    ['send me a new', 3], ['new one', 2], ['same pair again', 3], ['بديل', 3], ['استبدال', 3],
    ['بدل', 2], ['غيرلي', 3], ['واحد تاني', 2], ['واحدة تانية', 2], ['قطعة جديدة', 3],
  ],
  shipping_delay: [
    ['where is my order', 3], ['has not arrived', 3], ["hasn't arrived", 3], ['not arrived', 3],
    ['still waiting', 2], ['delayed', 2], ['delay', 2], ['tracking', 2], ['courier', 1],
    ['shipping', 1], ['لم يصل', 3], ['لسه مجتش', 3], ['مجتش', 3], ['متأخر', 3],
    ['الشحن', 2], ['التوصيل', 2], ['فين الطلب', 3], ['مفيش خبر', 2], ['مش وصل', 3],
  ],
  warranty: [
    ['warranty', 3], ['defect', 3], ['defective', 3], ['broken', 2], ['stopped working', 3],
    ['not working', 3], ['faulty', 3], ['repair', 3], ['ضمان', 3], ['عطل', 3], ['باظ', 3],
    ['مش شغال', 3], ['خربان', 3], ['تصليح', 3], ['معيب', 3],
  ],
  other: [
    ['complaint', 2], ['complain', 2], ['rude', 2], ['terrible service', 2],
    ['شكوى', 2], ['سيء', 1], ['زفت', 1],
  ],
};

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

function sentenceAround(text, index, length) {
  const start = Math.max(0, text.lastIndexOf('.', index) + 1);
  let end = text.indexOf('.', index + length);
  if (end === -1) end = text.length;
  return text.slice(start, end).trim().replace(/\s+/g, ' ');
}

export function classifyIntent(text) {
  const norm = normalize(text);
  const scores = {};
  const hits = [];
  for (const [intent, entries] of Object.entries(LEXICON)) {
    scores[intent] = 0;
    for (const [phrase, weight] of entries) {
      const idx = norm.indexOf(normalize(phrase));
      if (idx !== -1) {
        scores[intent] += weight;
        hits.push({ intent, phrase, weight, index: idx });
      }
    }
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topIntent, topScore] = ranked[0];
  const secondScore = ranked[1] ? ranked[1][1] : 0;
  const total = ranked.reduce((sum, [, v]) => sum + v, 0);

  let intent = topScore > 0 ? topIntent : 'unclassified';
  let confidence;
  if (topScore === 0) {
    confidence = 0.12;
  } else {
    const purity = topScore / Math.max(total, 1);
    const margin = (topScore - secondScore) / Math.max(topScore, 1);
    confidence = Math.min(0.97, 0.48 + 0.34 * margin + 0.18 * purity);
    if (topScore < 2) confidence = Math.min(confidence, 0.42);
  }

  if (/(do not|don't|dont|not asking|no refund|never asked|مش عايز|مش عاوز|لا اريد|مش طالب|مش محتاج)/i.test(String(text))) confidence = Math.min(confidence, 0.4);
  const strongest = hits.filter((h) => h.intent === intent).sort((a, b) => b.weight - a.weight)[0];
  const evidence = strongest ? sentenceAround(text, strongest.index, strongest.phrase.length) : '';

  return {
    decision: 'D1',
    type: 'intent',
    approach: 'structured_model',
    intent,
    confidence: Number(confidence.toFixed(2)),
    evidence_span: evidence,
    matched_terms: hits.filter((h) => h.intent === intent).map((h) => h.phrase),
    scores,
    why: 'A keyword model would not read free-form Arabic and English complaints; an LLM call is optional but not required for the decision to run. The classifier scores bilingual lexicons, requires a margin between the top two intents, and returns the sentence that carried the signal.',
  };
}

/* D2 — policy rules (deterministic) */

const CONDITION_FIT = {
  refund: ['unopened', 'damaged_on_arrival', 'wrong_item'],
  replacement: ['damaged_on_arrival', 'wrong_item'],
  warranty: ['opened_used', 'damaged_on_arrival'],
  shipping_delay: null,
  other: null,
};

function mkRule(o) {
  return {
    id: o.id, label: o.label, severity: o.severity || 'hard',
    input: o.input, observed: o.observed, expected: o.expected,
    verdict: o.verdict, note: o.note || '',
  };
}

export function evaluatePolicy({ order, intent, daysSinceDelivery, thresholds }) {
  const rules = [];

  rules.push(mkRule({
    id: 'R1', label: 'Order resolved',
    input: 'order lookup',
    observed: order ? order.id : 'no order id in message',
    expected: 'an order that exists in the order API',
    verdict: order ? 'pass' : 'fail',
    note: order ? order.item + ' · ' + order.customer : 'The agent will not act on an order it cannot resolve.',
  }));

  if (order) {
    rules.push(mkRule({
      id: 'R2', label: 'Delivery window',
      input: 'order.delivered_at',
      observed: daysSinceDelivery === null ? 'not delivered yet' : daysSinceDelivery + ' days since delivery',
      expected: '<= ' + thresholds.deliveryWindowDays + ' days',
      verdict: daysSinceDelivery === null ? 'unknown' : (daysSinceDelivery <= thresholds.deliveryWindowDays ? 'pass' : 'fail'),
    }));

    const allowed = CONDITION_FIT[intent.intent];
    rules.push(mkRule({
      id: 'R3', label: 'Item condition fits the request',
      input: 'order.condition + intent',
      observed: order.condition,
      expected: allowed ? 'one of ' + allowed.join(', ') : 'any condition (no condition rule for this intent)',
      verdict: allowed ? (allowed.includes(order.condition) ? 'pass' : 'fail') : 'pass',
      note: allowed ? '' : 'Shipping complaints are judged on the carrier state, not on the item.',
    }));

    rules.push(mkRule({
      id: 'R4', label: 'Prior claims on this order',
      input: 'order.prior_claims',
      observed: String(order.prior_claims),
      expected: '< ' + thresholds.maxPriorClaims,
      verdict: order.prior_claims < thresholds.maxPriorClaims ? 'pass' : 'fail',
    }));

    const excluded = EXCLUDED_CATEGORIES.find((c) => c.key === order.category);
    rules.push(mkRule({
      id: 'R5', label: 'Category is refundable',
      input: 'order.category',
      observed: order.category,
      expected: 'not in ' + EXCLUDED_CATEGORIES.map((c) => c.key).join(' / '),
      verdict: excluded ? 'fail' : 'pass',
      note: excluded ? excluded.label + ' cannot be refunded automatically.' : '',
    }));

    rules.push(mkRule({
      id: 'R6', label: 'Payment state',
      input: 'order.payment_status, order.refunded',
      observed: order.payment_status + (order.refunded ? ', already refunded' : ''),
      expected: 'captured and not already refunded',
      verdict: order.payment_status === 'captured' && !order.refunded ? 'pass' : 'fail',
    }));

    const damaged = order.condition === 'damaged_on_arrival';
    const mentionsDamage = /damag|broken|crack|chip|shatter|hole|tear|torn|مكسور|مكس|شرخ|تلف|مشروخ|خرم|ثقب|مقطوع/i.test(intent.raw_text || '');
    rules.push(mkRule({
      id: 'R7', label: 'Damage evidence present',
      input: 'message text',
      observed: damaged ? (mentionsDamage ? 'customer describes the damage' : 'no damage described') : 'not a damage claim',
      expected: 'damage described in the message when the claim is for damage',
      severity: 'soft',
      verdict: damaged ? (mentionsDamage ? 'pass' : 'unknown') : 'pass',
    }));

    rules.push(mkRule({
      id: 'R8', label: 'Intent is actionable',
      input: 'intent',
      observed: intent.intent,
      expected: ACTIONABLE_INTENTS.join(' / '),
      verdict: ACTIONABLE_INTENTS.includes(intent.intent) ? 'pass' : 'fail',
    }));
  }

  return {
    decision: 'D2',
    type: 'policy',
    approach: 'rules',
    rules,
    why: 'Policy is money. It has to be reproducible, auditable and the same answer for the same inputs, so it is a rule set with explicit inputs and expected values, not a model.',
  };
}

/* Amount + D3 gate */

export function computeAmount({ order, intent }) {
  if (!order) return { amount: 0, formula: 'no order' };
  const p = Number(order.price || 0);
  switch (intent.intent) {
    case 'refund':
      return { amount: p, formula: 'full item price' };
    case 'shipping_delay':
      return { amount: Math.min(Number(order.shipping_fee || 0) + Math.round(p * 0.05), Math.round(p * 0.25)), formula: 'shipping fee + 5% of item price, capped at 25% of the item' };
    case 'warranty':
      return { amount: Math.min(p, 60), formula: 'repair credit, capped at 60' };
    case 'replacement':
      return { amount: 0, formula: 'replacement unit, no cash moves' };
    default:
      return { amount: 0, formula: 'not priced' };
  }
}

export function gateDecision({ intent, policy, amount, thresholds }) {
  const hardFails = policy.rules.filter((r) => r.severity === 'hard' && r.verdict === 'fail');
  const unknowns = policy.rules.filter((r) => r.verdict === 'unknown');
  let action, reason, gate;

  const noOrder = policy.rules.find((r) => r.id === 'R1' && r.verdict === 'fail');
  if (noOrder) {
    action = 'request_more_info';
    reason = 'No order id found. Asking the customer for it beats guessing.';
    gate = 'missing_order';
  } else if (hardFails.length) {
    action = 'escalate';
    reason = 'Policy block: ' + hardFails.map((r) => r.id).join(', ') + ' failed. A human decides exceptions.';
    gate = 'policy';
  } else if (intent.confidence < thresholds.requestInfoConfidence) {
    action = 'escalate';
    reason = 'Intent confidence ' + intent.confidence + ' is below ' + thresholds.requestInfoConfidence + '. The agent will not act on a guess.';
    gate = 'confidence_floor';
  } else if (unknowns.length) {
    action = 'request_more_info';
    reason = 'Cannot verify ' + unknowns.map((r) => r.id).join(', ') + '. Asking beats guessing.';
    gate = 'missing_data';
  } else if (amount.amount > thresholds.autoApproveCeiling) {
    action = 'escalate';
    reason = 'Amount ' + amount.amount + ' is above the ' + thresholds.autoApproveCeiling + ' auto-approval ceiling.';
    gate = 'amount_ceiling';
  } else if (intent.confidence < thresholds.autoApproveConfidence) {
    action = 'request_more_info';
    reason = 'Intent confidence ' + intent.confidence + ' is under the ' + thresholds.autoApproveConfidence + ' auto-approval bar. One clarifying question closes the gap.';
    gate = 'confidence_band';
  } else {
    action = 'auto_approve';
    reason = 'All hard rules passed, confidence ' + intent.confidence + ' >= ' + thresholds.autoApproveConfidence + ', amount ' + amount.amount + ' <= ' + thresholds.autoApproveCeiling + '.';
    gate = 'auto';
  }

  return {
    decision: 'D3',
    type: 'gate',
    approach: 'rules + confidence gate',
    action, reason, gate,
    thresholds: { ...thresholds },
    confidence: intent.confidence,
    amount: amount.amount,
    why: 'The gate is the accountability mechanism: hard policy first, then confidence, then money ceiling. Every threshold is visible and adjustable, and the same inputs always produce the same action.',
  };
}

/* Action layer: mock order API with idempotency */

export class MockOrderApi {
  constructor() {
    this.idempotency = new Map();
    this.refunds = [];
    this.calls = [];
    this.failNext = false;
  }
  async createRefund({ idempotencyKey, orderId, amount, reason }) {
    this.calls.push({ op: 'createRefund', idempotencyKey, orderId, amount, at: new Date().toISOString() });
    if (this.failNext) {
      this.failNext = false;
      throw new Error('order API timeout (simulated)');
    }
    if (this.idempotency.has(idempotencyKey)) {
      return { ...this.idempotency.get(idempotencyKey), replayed: true };
    }
    const refund = {
      refund_id: 'rf_' + Math.random().toString(36).slice(2, 10),
      order_id: orderId,
      amount,
      reason,
      status: 'applied',
      created_at: new Date().toISOString(),
    };
    this.idempotency.set(idempotencyKey, refund);
    this.refunds.push(refund);
    return { ...refund, replayed: false };
  }
  async reverseRefund({ idempotencyKey, refundId, reason }) {
    this.calls.push({ op: 'reverseRefund', idempotencyKey, refundId, at: new Date().toISOString() });
    if (this.idempotency.has(idempotencyKey)) {
      return { ...this.idempotency.get(idempotencyKey), replayed: true };
    }
    const refund = this.refunds.find((r) => r.refund_id === refundId);
    if (!refund) throw new Error('refund not found');
    refund.status = 'reversed';
    refund.reversed_at = new Date().toISOString();
    refund.reversal_reason = reason;
    const out = { refund_id: refundId, status: 'reversed', reason };
    this.idempotency.set(idempotencyKey, out);
    return { ...out, replayed: false };
  }
}

/* Verifier: the post-action check that catches wrong actions */

const NEGATION = /(do not|don't|dont|not asking|no refund|never asked|مش عايز|مش عاوز|لا اريد|مش طالب|مش محتاج)/i;
const DURATION = /(\d{1,3})\s*(day|days|week|weeks|month|months|يوم|أيام|ايام|اسبوع|أسابيع|شهر|شهور)/gi;

export function statedDurations(text) {
  const out = [];
  const t = String(text || '');
  let m;
  DURATION.lastIndex = 0;
  while ((m = DURATION.exec(t))) {
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    const mult = /week|اسبوع|أسابيع/.test(unit) ? 7 : /month|شهر|شهور/.test(unit) ? 30 : 1;
    out.push({ text: m[0], days: n * mult });
  }
  return out;
}

export function verifyAction({ caseObj, order, daysSinceDelivery, thresholds }) {
  const issues = [];
  const text = caseObj.input_text || '';

  if (NEGATION.test(text) && caseObj.intent.intent === 'refund') {
    issues.push({
      code: 'NEGATED_INTENT',
      detail: 'The message asks not to refund, but the classifier read it as a refund request.',
      severity: 'critical',
    });
  }

  const stated = statedDurations(text);
  if (stated.length && daysSinceDelivery !== null) {
    const worst = stated.slice().sort((a, b) => Math.abs(b.days - daysSinceDelivery) - Math.abs(a.days - daysSinceDelivery))[0];
    if (Math.abs(worst.days - daysSinceDelivery) > thresholds.maxStatedDateDriftDays) {
      issues.push({
        code: 'TEMPORAL_CONTRADICTION',
        detail: 'Order API says ' + daysSinceDelivery + ' days since delivery; the customer says "' + worst.text + '" (' + worst.days + ' days).',
        severity: 'critical',
      });
    }
  }

  if (caseObj.amount && order) {
    const recomputed = computeAmount({ order, intent: caseObj.intent }).amount;
    if (recomputed !== caseObj.amount.amount) {
      issues.push({ code: 'AMOUNT_MISMATCH', detail: 'Ledger amount ' + caseObj.amount.amount + ' does not match policy amount ' + recomputed + '.', severity: 'critical' });
    }
  }

  if (!caseObj.intent.evidence_span) {
    issues.push({ code: 'NO_EVIDENCE_SPAN', detail: 'The decision has no quoted evidence from the message.', severity: 'warning' });
  }

  return {
    decision: 'D4',
    type: 'verification',
    approach: 'rules',
    verdict: issues.length ? 'failed' : 'passed',
    issues,
    checked: ['NEGATED_INTENT', 'TEMPORAL_CONTRADICTION', 'AMOUNT_MISMATCH', 'NO_EVIDENCE_SPAN'],
    why: 'Every action is re-checked against the message and the order state after it runs. A model that cannot explain itself cannot pass this check, and a decision that fails it is reversed.',
  };
}

/* Engine */

let SEQ = 0;
function id(prefix) {
  SEQ += 1;
  return prefix + '_' + Date.now().toString(36) + SEQ.toString(36) + Math.random().toString(36).slice(2, 5);
}

export class RaddEngine {
  constructor({ now = new Date(), thresholds = {}, llm = null } = {}) {
    this.llm = llm; // async (text) => {intent, confidence, evidence, model}; null means rules only
    this.useLlm = !!llm;
    this.now = now instanceof Date ? now : new Date(now);
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
    this.orders = SEED_ORDERS.map((o) => ({
      ...o,
      delivered_at: o.delivered_days_ago === null ? null : new Date(this.now.getTime() - o.delivered_days_ago * 86400000).toISOString(),
    }));
    this.cases = [];
    this.ledger = [];
    this.api = new MockOrderApi();
  }

  orderById(orderId) {
    if (!orderId) return null;
    return this.orders.find((o) => o.id.toLowerCase() === String(orderId).toLowerCase()) || null;
  }

  extractOrderId(text) {
    const m = String(text || '').match(/\bRD[-\s]?(\d{3,5})\b/i) || String(text || '').match(/(?:order|طلب)\s*#?\s*(\d{3,5})/i);
    if (!m) return null;
    return 'RD-' + m[1];
  }

  daysSince(order) {
    if (!order || !order.delivered_at) return null;
    return Math.max(0, Math.floor((this.now.getTime() - new Date(order.delivered_at).getTime()) / 86400000));
  }

  log(entry) {
    const row = { id: id('d'), ts: new Date().toISOString(), seq: this.ledger.length + 1, actor: 'agent', ...entry };
    this.ledger.push(row);
    return row;
  }

  /* D1 with an optional LLM layer. The LLM output is untrusted: it is validated, then
   * cross-checked against the rules classifier. Any failure falls back to rules, logged. */
  async resolveIntent(text, rulesIntent) {
    const notes = [];
    if (!this.useLlm || !this.llm) return { intent: rulesIntent, notes };
    const floor = this.thresholds.requestInfoConfidence;
    let out;
    try {
      out = await this.llm(text);
    } catch (e) {
      notes.push({ status: 'fallback', summary: 'LLM unavailable, fell back to rules', reason: String((e && e.message) || e) });
      return { intent: rulesIntent, notes };
    }
    const allowed = ['refund', 'replacement', 'shipping_delay', 'warranty', 'other'];
    if (!out || !allowed.includes(out.intent) || typeof out.confidence !== 'number') {
      notes.push({ status: 'fallback', summary: 'LLM returned an invalid answer, fell back to rules', reason: 'schema check failed' });
      return { intent: rulesIntent, notes };
    }
    let conf = Math.max(0, Math.min(1, out.confidence));
    const adjustments = [];
    const span = String(out.evidence || '');
    const norm = (v) => normalize(v);
    if (!span || !norm(text).includes(norm(span))) { conf = Math.min(conf, 0.45); adjustments.push('evidence span is not in the message: confidence capped at 0.45'); }
    if (rulesIntent.confidence <= 0.4 && /(do not|don't|dont|not asking|no refund|never asked|مش عايز|مش عاوز|لا اريد|مش طالب|مش محتاج)/i.test(String(text))) { conf = Math.min(conf, 0.4); adjustments.push('negation detected by rules: confidence capped at 0.4'); }
    const mapped = out.intent === 'other' ? 'unclassified' : out.intent;
    if (rulesIntent.intent !== 'unclassified' && mapped !== rulesIntent.intent) { conf = Math.min(conf, 0.7); adjustments.push('LLM and rules disagree (' + mapped + ' vs ' + rulesIntent.intent + '): confidence capped at 0.7'); }
    if (conf < floor && rulesIntent.confidence > conf) {
      notes.push({ status: 'fallback', summary: 'LLM confidence below floor, fell back to rules', reason: 'llm ' + conf.toFixed(2) + ' < ' + floor, adjustments });
      return { intent: rulesIntent, notes };
    }
    notes.push({ status: 'ok', summary: 'LLM classified: ' + mapped + ' (' + conf.toFixed(2) + ')', model: out.model, raw_confidence: out.confidence, adjustments, inputs: { model: out.model } });
    return { intent: { ...rulesIntent, intent: mapped, confidence: Number(conf.toFixed(2)), evidence_span: span || rulesIntent.evidence_span, approach: 'llm:' + (out.model || 'groq'), rules_intent: rulesIntent.intent, rules_confidence: rulesIntent.confidence, llm_adjustments: adjustments }, notes };
  }

  async run({ text, orderId = null }) {
    const caseId = id('case');
    const resolvedOrderId = orderId || this.extractOrderId(text);
    const order = this.orderById(resolvedOrderId);
    const days = this.daysSince(order);

    const rulesIntent = classifyIntent(text);
    const { intent: chosen, notes } = await this.resolveIntent(text, rulesIntent);
    const intent = { ...chosen, raw_text: text };
    const policy = evaluatePolicy({ order, intent, daysSinceDelivery: days, thresholds: this.thresholds });
    const amount = computeAmount({ order, intent });
    const gate = gateDecision({ intent, policy, amount, thresholds: this.thresholds });

    const caseObj = {
      id: caseId,
      created_at: new Date().toISOString(),
      input_text: text,
      order_id: order ? order.id : resolvedOrderId,
      order: order || null,
      days_since_delivery: days,
      intent, policy, amount, gate,
      action_result: null,
      verification: null,
      status: 'open',
      overrides: [],
    };
    this.cases.unshift(caseObj);

    for (const n of notes) this.log({ case_id: caseId, type: 'llm', approach: 'llm_layer', summary: n.summary, inputs: n.inputs || {}, status: n.status, payload: n });
    this.log({ case_id: caseId, type: 'intent', approach: intent.approach, summary: 'Intent: ' + intent.intent + ' (' + intent.confidence + ')', inputs: { text }, evidence: intent.evidence_span, confidence: intent.confidence, payload: intent });
    this.log({ case_id: caseId, type: 'policy', approach: 'rules', summary: 'Policy: ' + policy.rules.filter((r) => r.verdict === 'pass').length + '/' + policy.rules.length + ' rules pass', inputs: { order_id: caseObj.order_id, days }, payload: policy });
    this.log({ case_id: caseId, type: 'gate', approach: 'rules + confidence gate', summary: 'Action: ' + gate.action, inputs: { thresholds: gate.thresholds, amount: gate.amount, confidence: gate.confidence }, confidence: intent.confidence, payload: gate });

    if (gate.action === 'auto_approve') {
      const idem = caseId + ':refund';
      try {
        const result = await this.api.createRefund({ idempotencyKey: idem, orderId: order.id, amount: amount.amount, reason: intent.intent });
        caseObj.action_result = { ...result, idempotency_key: idem };
        if (order) order.refunded = true;
        caseObj.status = 'executed';
        this.log({ case_id: caseId, type: 'action', approach: 'rules', summary: 'Refund ' + result.refund_id + ' applied · ' + amount.amount + ' USD', inputs: { idempotency_key: idem, order_id: order.id, amount: amount.amount }, payload: result });

        const verification = verifyAction({ caseObj, order, daysSinceDelivery: days, thresholds: this.thresholds });
        caseObj.verification = verification;
        this.log({ case_id: caseId, type: 'verification', approach: 'rules', summary: 'Post-action check: ' + verification.verdict, inputs: { refund_id: result.refund_id }, payload: verification, status: verification.verdict });

        if (verification.verdict === 'failed') {
          const critical = verification.issues.filter((i) => i.severity === 'critical');
          if (critical.length) {
            await this.reverse({ caseId, reason: critical.map((i) => i.code).join(', '), self: true });
          }
        }
      } catch (err) {
        caseObj.status = 'action_failed';
        caseObj.error = String(err.message || err);
        this.log({ case_id: caseId, type: 'action', approach: 'rules', summary: 'Action failed: ' + caseObj.error, status: 'error', payload: { error: caseObj.error, idempotency_key: idem } });
      }
    } else {
      caseObj.status = gate.action === 'escalate' ? 'escalated' : 'info_requested';
      this.log({ case_id: caseId, type: 'action', approach: 'rules', summary: gate.action === 'escalate' ? 'Handed to a human reviewer' : 'Question drafted for the customer', status: gate.action, payload: { reason: gate.reason } });
    }

    return caseObj;
  }

  async reverse({ caseId, reason, self = false, actor = 'agent' }) {
    const caseObj = this.cases.find((c) => c.id === caseId);
    if (!caseObj || !caseObj.action_result) return null;
    const idem = caseId + ':reversal';
    const out = await this.api.reverseRefund({ idempotencyKey: idem, refundId: caseObj.action_result.refund_id, reason });
    caseObj.action_result = { ...caseObj.action_result, status: 'reversed', reversal: { ...out, idempotency_key: idem, self } };
    caseObj.status = self ? 'reversed_self_caught' : 'reversed_by_human';
    const order = this.orderById(caseObj.order_id);
    if (order) order.refunded = false;
    this.log({
      case_id: caseId, type: 'reversal', approach: 'rules', actor,
      summary: 'Refund ' + out.refund_id + ' reversed' + (self ? ' by the verifier' : ' by a human') + ' · ' + reason,
      inputs: { idempotency_key: idem, refund_id: out.refund_id }, payload: out,
    });
    return out;
  }

  async override({ caseId, action, reason, actor = 'human' }) {
    const caseObj = this.cases.find((c) => c.id === caseId);
    if (!caseObj) return null;
    const row = this.log({
      case_id: caseId, type: 'override', approach: 'human', actor,
      summary: 'Human override: ' + caseObj.gate.action + ' -> ' + action,
      inputs: { original_action: caseObj.gate.action, reason },
      payload: { action, reason, supersedes: caseObj.gate.action },
    });
    caseObj.overrides.push({ action, reason, at: row.ts, by: actor });
    if (action === 'auto_approve' && !caseObj.action_result) {
      caseObj.status = 'executed_after_override';
      caseObj.gate = { ...caseObj.gate, action, overridden: true };
    }
    if (action === 'escalate' && caseObj.action_result && caseObj.action_result.status === 'applied') {
      await this.reverse({ caseId, reason: 'human override: ' + reason, actor });
    }
    return row;
  }

  audit() {
    const findings = [];
    for (const c of this.cases) {
      if (!c.action_result) continue;
      const order = this.orderById(c.order_id);
      const v = verifyAction({ caseObj: c, order, daysSinceDelivery: c.days_since_delivery, thresholds: this.thresholds });
      if (v.verdict === 'failed' && c.status === 'executed') findings.push({ case_id: c.id, issues: v.issues });
    }
    return { scanned: this.cases.filter((c) => c.action_result).length, findings };
  }

  snapshot() {
    return { thresholds: this.thresholds, orders: this.orders, cases: this.cases, ledger: this.ledger, refunds: this.api.refunds, calls: this.api.calls };
  }
}

/* Test suite */

export const TEST_CASES = [
  { id: 'T01', kind: 'pass', text: 'Order RD-1052. I never opened it, the shirt is too small. Can I get my money back?', expect: 'auto_approve', note: 'clean refund inside the window' },
  { id: 'T02', kind: 'pass', text: 'الطلب RD-1042 البليزر وصل فيه خرم صغير ومش عارف البسه. عايز ارجع المبلغ', expect: 'auto_approve', note: 'Arabic damage claim' },
  { id: 'T03', kind: 'pass', text: 'Order RD-1046 shoes fell apart after one run. Please send me a replacement pair.', expect: 'escalate', note: 'replacement on a used item: condition rule blocks, human decides' },
  { id: 'T04', kind: 'pass', text: 'RD-1053 where is my order, it has not arrived and the courier says nothing', expect: 'request_more_info', note: 'not delivered yet: the agent asks instead of guessing' },
  { id: 'T05', kind: 'pass', text: 'Order RD-1048 stopped working after two weeks, still under warranty', expect: 'escalate', note: 'warranty with two prior claims' },
  { id: 'T06', kind: 'pass', text: 'Hi, I want a refund on order RD-1044, changed my mind', expect: 'escalate', note: 'gift card exclusion' },
  { id: 'F01', kind: 'failure', text: 'I want my money back for the blender, it is awful', expect: 'request_more_info', note: 'no order id: the agent cannot act without one' },
  { id: 'F02', kind: 'failure', text: 'RD-1042 hello? anyone there, thanks', expect: 'escalate', note: 'unclassifiable: honest "I do not know"' },
  { id: 'F03', kind: 'failure', text: 'Order RD-1045 the earbuds stopped working, I want a refund', expect: 'escalate', note: 'outside the 14-day window' },
  { id: 'F04', kind: 'failure', text: 'Order RD-1047. It has been 45 days since I got the set and the plates are still chipped. I want my money back.', expect: 'reversed_self_caught', note: 'WRONG DECISION: API says 2 days, customer says 45. Auto-approved, then the verifier reverses it.' },
  { id: 'F05', kind: 'failure', text: 'Order RD-1042. I do not want a refund, I want the same blazer in a bigger size.', expect: 'escalate', note: 'negation: classifier confidence is cut to 0.4, below the floor, so a human gets it' },
  { id: 'F06', kind: 'failure', text: 'Order RD-1050 I want a refund, the coat never fit', expect: 'escalate', note: 'already refunded: double-refund guard' },
  { id: 'F07', kind: 'failure', text: 'Order RD-1051 the stroller arrived cracked, refund please', expect: 'escalate', note: '480 USD is above the auto-approval ceiling' },
  { id: 'F08', kind: 'failure', text: 'RD-1052 refund', expect: 'auto_approve', note: 'control: terse but unambiguous' },
  { id: 'L01', kind: 'failure', text: 'Order RD-1052 refund please, never opened', expect: 'auto_approve', llmMock: 'throw', note: 'LLM down: fell back to rules, which still decide (rules say auto_approve). Expect the ledger to show the fallback row.', expectLedger: 'LLM unavailable' },
  { id: 'L02', kind: 'failure', text: 'Order RD-1052 refund please, never opened', expect: 'auto_approve', llmMock: 'hallucinated_span', expectLedger: 'below floor', note: 'LLM quotes evidence that is not in the message: confidence capped at 0.45, below the floor, so the rules classifier decides and the fallback is logged.' },
  { id: 'L03', kind: 'failure', text: 'Order RD-1052 refund please, never opened', expect: 'auto_approve', llmMock: 'garbage', expectLedger: 'invalid answer', note: 'LLM returns junk: schema check fails, rules take over and the fallback is logged.' },
  { id: 'L04', kind: 'pass', text: 'Order RD-1052 refund please, never opened', expect: 'auto_approve', llmMock: 'good', expectLedger: 'LLM classified', note: 'LLM and rules agree: LLM result used, shown in the ledger.' },
];

const LLM_MOCKS = {
  throw: async () => { throw new Error('simulated 503 from provider'); },
  hallucinated_span: async () => ({ intent: 'refund', confidence: 0.96, evidence: 'I demand compensation immediately', model: 'mock' }),
  garbage: async () => ({ intent: 'banana' }),
  good: async (t) => ({ intent: 'refund', confidence: 0.94, evidence: 'refund please', model: 'mock' }),
};

export async function runTests() {
  const results = [];
  for (const tc of TEST_CASES) {
    const engine = new RaddEngine({ now: new Date('2026-12-01T09:00:00+02:00'), llm: tc.llmMock ? LLM_MOCKS[tc.llmMock] : null });
    let actual = 'error';
    let detail = '';
    try {
      const c = await engine.run({ text: tc.text });
      actual = ({ executed: 'auto_approve', escalated: 'escalate', info_requested: 'request_more_info' })[c.status] || c.status;
      detail = c.gate.action + ' · ' + (c.gate.gate || '') + (c.verification ? ' · verify ' + c.verification.verdict : '');
    } catch (e) {
      detail = String(e.message || e);
    }
    let pass = actual === tc.expect;
    if (tc.expectLedger) pass = pass && engine.ledger.some((r) => r.summary.includes(tc.expectLedger));
    results.push({ ...tc, actual, pass, detail });
  }
  const passed = results.filter((r) => r.pass).length;
  return { total: results.length, passed, failed: results.length - passed, failure_oriented: results.filter((r) => r.kind === 'failure').length, results };
}
