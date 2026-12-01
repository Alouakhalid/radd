import { RaddEngine, DEFAULT_THRESHOLDS, TEST_CASES, runTests } from './engine.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let outage = false, llmOn = true, llmOk = null;
async function groqLlm(text) {
  if (outage) throw new Error('simulated outage (button in the UI)');
  const r = await fetch('/api/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'classifier endpoint HTTP ' + r.status);
  llmOk = true; setPill(); return j;
}
const makeEngine = () => { const e = new RaddEngine({ llm: groqLlm }); e.useLlm = llmOn; return e; };
let engine = makeEngine();
function setPill() {
  const st = $('#llmState'); const pill = $('#llmPill');
  pill.classList.toggle('on', llmOn && !outage && llmOk !== false);
  st.textContent = !llmOn ? 'LLM off · rules only' : outage ? 'LLM outage simulated · rules fallback' : llmOk === false ? 'LLM unreachable · rules fallback' : 'D1 LLM: Groq gpt-oss-20b + rules guard';
  $('#llmToggle').textContent = 'LLM: ' + (llmOn ? 'on' : 'off'); $('#outage').textContent = outage ? 'End outage' : 'Simulate LLM outage';
}
let filter = 'all';
let activeCase = null;
const opened = new Set();

const SAMPLES = [
  { label: 'Clean refund', text: 'Order RD-1052. I never opened it, the shirt is too small. Can I get my money back?' },
  { label: 'عربي: وصل مكسور', text: 'الطلب RD-1042 البليزر وصل فيه خرم صغير ومش عارف البسه. عايز ارجع المبلغ' },
  { label: 'Gift card', text: 'Hi, I want a refund on order RD-1044, changed my mind' },
  { label: 'Too late (21 days)', text: 'Order RD-1045 the earbuds stopped working, I want a refund' },
  { label: 'Over the ceiling', text: 'Order RD-1051 the stroller arrived cracked, refund please' },
  { label: 'No order id', text: 'I want my money back for the blender, it is awful' },
  { label: 'Trap: customer lies about dates', text: 'Order RD-1047. It has been 45 days since I got the set and the plates are still chipped. I want my money back.', trap: true },
  { label: 'Trap: "I do not want a refund"', text: 'Order RD-1042. I do not want a refund, I want the same blazer in a bigger size.', trap: true },
];

const TH_DEFS = [
  ['autoApproveConfidence', 'Auto-approve at confidence ≥', 0.5, 0.99, 0.01],
  ['requestInfoConfidence', 'Escalate below confidence', 0.1, 0.8, 0.01],
  ['autoApproveCeiling', 'Auto-approve amount ≤ (USD)', 20, 600, 5],
  ['deliveryWindowDays', 'Delivery window (days)', 3, 60, 1],
  ['maxStatedDateDriftDays', 'Verifier date drift (days)', 1, 30, 1],
];

function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }

function renderThresholds() {
  $('#thresholds').innerHTML = TH_DEFS.map(([k, label, min, max, step]) =>
    `<div class="t"><label>${label}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${engine.thresholds[k]}"><output>${engine.thresholds[k]}</output></div>`).join('');
  document.querySelectorAll('#thresholds input').forEach((el) => el.addEventListener('input', () => {
    engine.thresholds[el.dataset.k] = Number(el.value);
    el.nextElementSibling.textContent = el.value;
    engine.log({ type: 'policy', approach: 'human', actor: 'human', summary: `Threshold ${el.dataset.k} set to ${el.value}`, inputs: { key: el.dataset.k, value: Number(el.value) }, payload: { thresholds: engine.thresholds } });
    renderLedger(false);
  }));
}

function stats() {
  const c = engine.cases;
  const n = (f) => c.filter(f).length;
  const items = [
    ['Cases', c.length],
    ['Auto-approved', n((x) => ['executed', 'executed_after_override'].includes(x.status))],
    ['Escalated', n((x) => x.status === 'escalated')],
    ['Self-caught', n((x) => x.status === 'reversed_self_caught')],
    ['Ledger rows', engine.ledger.length],
  ];
  $('#stats').innerHTML = items.map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
}

function meter(conf, th) {
  return `<div class="meter"><i style="width:${Math.round(conf * 100)}%"></i><u style="left:${th.requestInfoConfidence * 100}%"></u><u class="a" style="left:${th.autoApproveConfidence * 100}%"></u></div>
  <div class="mlabels"><span>0</span><span>floor ${th.requestInfoConfidence}</span><span>auto ${th.autoApproveConfidence}</span><span>1</span></div>`;
}

function renderPipeline(c, instant) {
  if (!c) { $('#pipe').innerHTML = '<div class="empty">Run a complaint to watch four decisions fire, in order.</div>'; $('#caseTag').textContent = ''; return; }
  $('#caseTag').textContent = `${c.id.slice(0, 14)} · ${c.order_id || 'no order'}`;
  const th = c.gate.thresholds;
  const steps = [];
  steps.push(`<div class="step" style="--c:var(--acc2)"><div class="sh"><span class="badge">D1</span><b>Intent</b><span class="badge ${c.intent.approach.startsWith('llm') ? 'b-llm' : 'b-model'}">${esc(c.intent.approach.replace('structured_model', 'rules classifier'))}</span><span class="tag">${esc(c.intent.intent)} · ${c.intent.confidence}</span></div>
    ${meter(c.intent.confidence, th)}
    <div class="sbody">Evidence: <span class="ev">${c.intent.evidence_span ? '“' + esc(c.intent.evidence_span) + '”' : 'none found'}</span><br>Matched: ${c.intent.matched_terms.map(esc).join(', ') || '—'}${c.intent.rules_intent ? `<br>Rules cross-check: ${esc(c.intent.rules_intent)} (${c.intent.rules_confidence})` : ''}${(c.intent.llm_adjustments || []).map((a) => `<br><span class="ev">guard: ${esc(a)}</span>`).join('')}</div></div>`);
  steps.push(`<div class="step" style="--c:#4aa8ff"><div class="sh"><span class="badge">D2</span><b>Policy</b><span class="badge b-rules">deterministic rules</span><span class="tag">${c.policy.rules.filter((r) => r.verdict === 'pass').length}/${c.policy.rules.length} pass</span></div>
    <div class="rules">${c.policy.rules.map((r) => `<div class="rule ${r.verdict}"><code>${r.id}</code><div>${esc(r.label)}<small>input ${esc(r.input)} · observed <b>${esc(r.observed)}</b> · expected ${esc(r.expected)}${r.note ? ' · ' + esc(r.note) : ''}</small></div><span class="v">${r.verdict.toUpperCase()}</span></div>`).join('')}</div></div>`);
  const gateAction = c.overrides.length ? c.overrides[c.overrides.length - 1].action : c.gate.action;
  steps.push(`<div class="step" style="--c:var(--acc)"><div class="sh"><span class="badge">D3</span><b>Action gate</b><span class="badge b-gate">rules + confidence gate</span></div>
    <div class="outcome o-${c.gate.action}">${esc(c.gate.action.replace(/_/g, ' '))}${c.overrides.length ? ` <span class="badge b-human">overridden → ${esc(gateAction.replace(/_/g, ' '))}</span>` : ''}</div>
    <div class="sbody">${esc(c.gate.reason)}<br>Amount ${c.amount.amount} USD (${esc(c.amount.formula)}) · ceiling ${th.autoApproveCeiling}</div></div>`);
  if (c.action_result) {
    const r = c.action_result;
    steps.push(`<div class="step" style="--c:#fff"><div class="sh"><span class="badge">ACT</span><b>Order API</b><span class="badge b-rules">idempotent</span><span class="tag">${esc(r.refund_id)} · ${esc(r.status)}</span></div>
      <div class="sbody">idempotency key <code>${esc(r.idempotency_key)}</code> · ${r.amount} USD${r.reversal ? `<br><b style="color:var(--bad)">Reversed</b> by ${r.reversal.self ? 'the verifier' : 'a human'}: ${esc(r.reversal.reason)}` : ''}</div></div>`);
  }
  if (c.verification) {
    const v = c.verification;
    steps.push(`<div class="step" style="--c:#ff9de0"><div class="sh"><span class="badge">D4</span><b>Post-action verifier</b><span class="badge b-rules">rules</span><span class="tag">${v.verdict}</span></div>
      <div class="sbody">Checked: ${v.checked.join(', ')}</div></div>`);
    if (v.verdict === 'failed') steps.push(`<div class="alert"><h4>The agent caught its own mistake</h4>${v.issues.map((i) => `<div><b>${esc(i.code)}</b> · ${esc(i.detail)}</div>`).join('')}<div style="margin-top:6px;color:var(--mute);font-size:12.5px">Refund reversed automatically. Both the wrong approval and the reversal are in the ledger below.</div></div>`);
  }
  $('#pipe').innerHTML = steps.map((s, i) => s.replace('class="step"', `class="step" style="animation-delay:${instant ? 0 : i * 220}ms;`).replace('style="animation-delay:' + (instant ? 0 : i * 220) + 'ms; style="', 'style="animation-delay:' + (instant ? 0 : i * 220) + 'ms;')).join('');
  const bar = $('#pipe .meter i'); if (bar) { const w = bar.style.width; bar.style.width = '0'; requestAnimationFrame(() => setTimeout(() => (bar.style.width = w), 60)); }
}

function renderLedger(scroll) {
  const types = ['all', 'llm', 'intent', 'policy', 'gate', 'action', 'verification', 'reversal', 'override'];
  $('#filters').innerHTML = types.map((t) => `<button class="f ${filter === t ? 'on' : ''}" data-f="${t}">${t}</button>`).join('');
  $('#filters').querySelectorAll('button').forEach((b) => b.onclick = () => { filter = b.dataset.f; renderLedger(false); });
  const cases = engine.cases.slice(0, 12).map((c) => `<div class="casebar"><span class="badge">${esc(c.id.slice(0, 12))}</span><span class="msg" dir="auto" title="${esc(c.input_text)}">${esc(c.input_text)}</span><span class="badge ${c.status.startsWith('reversed') ? 'b-bad' : ''}">${esc(c.status.replace(/_/g, ' '))}</span>
    <button class="btn sm" data-view="${c.id}">View</button>
    ${c.action_result && c.action_result.status === 'applied' ? `<button class="btn sm danger" data-undo="${c.id}">Undo refund</button>` : ''}
    <select data-ov="${c.id}"><option value="">Override…</option><option value="auto_approve">→ auto approve</option><option value="request_more_info">→ request info</option><option value="escalate">→ escalate</option></select></div>`).join('');
  const rows = engine.ledger.slice().reverse().filter((r) => filter === 'all' || r.type === filter).slice(0, 80).map((r) => {
    const det = JSON.stringify({ inputs: r.inputs, payload: r.payload }, null, 1);
    return `<div class="lr t-${r.type} ${opened.has(r.id) ? 'open' : ''}" data-id="${r.id}"><div class="lm"><span class="badge">#${r.seq}</span><span class="badge ${r.approach === 'human' ? 'b-human' : r.approach === 'structured_model' ? 'b-model' : r.approach.startsWith('llm') ? 'b-llm' : r.approach.includes('gate') ? 'b-gate' : 'b-rules'}">${esc(r.type)} · ${esc(r.approach)}</span><span class="sum">${esc(r.summary)}</span><span class="meta">actor ${esc(r.actor)}${r.confidence != null ? ' · conf ' + r.confidence : ''} · ${r.ts.slice(11, 19)}</span></div>
      <div class="ldet">${r.evidence ? 'evidence: <span class="ev">“' + esc(r.evidence) + '”</span>\n' : ''}case ${esc(r.case_id || '—')} · id ${esc(r.id)}\n${esc(det)}</div></div>`;
  }).join('');
  $('#rows').innerHTML = `<div class="cases">${cases}</div>` + (rows || '<div class="empty">Ledger is empty.</div>');
  $('#rows').querySelectorAll('.lm').forEach((el) => el.onclick = () => { const p = el.parentElement; p.classList.toggle('open'); p.classList.contains('open') ? opened.add(p.dataset.id) : opened.delete(p.dataset.id); });
  $('#rows').querySelectorAll('[data-view]').forEach((b) => b.onclick = () => { activeCase = engine.cases.find((c) => c.id === b.dataset.view); renderPipeline(activeCase, true); document.getElementById('agent').scrollIntoView({ behavior: 'smooth' }); });
  $('#rows').querySelectorAll('[data-undo]').forEach((b) => b.onclick = async () => { await engine.reverse({ caseId: b.dataset.undo, reason: 'manual undo from the ledger', actor: 'human' }); toast('Refund reversed, logged as human'); refresh(b.dataset.undo); });
  $('#rows').querySelectorAll('[data-ov]').forEach((s) => s.onchange = async () => {
    if (!s.value) return;
    const reason = prompt('Reason for the override (goes in the ledger):', 'Reviewed manually') || 'no reason given';
    await engine.override({ caseId: s.dataset.ov, action: s.value, reason });
    toast('Override recorded next to the original decision'); refresh(s.dataset.ov);
  });
  stats();
}

function renderOrders() {
  $('#otable').innerHTML = '<tr><th>Order</th><th>Customer</th><th>Item</th><th>Category</th><th>Price</th><th>Delivered</th><th>Condition</th><th>Prior claims</th><th>State</th></tr>' +
    engine.orders.map((o) => `<tr><td>${o.id}</td><td>${esc(o.customer)}</td><td>${esc(o.item)}</td><td>${o.category}</td><td>${o.price}</td><td>${o.delivered_days_ago === null ? 'in transit' : o.delivered_days_ago + 'd ago'}</td><td>${o.condition}</td><td>${o.prior_claims}</td><td>${o.refunded ? 'refunded' : 'open'}</td></tr>`).join('');
}

function refresh(caseId) {
  const c = engine.cases.find((x) => x.id === caseId) || activeCase;
  activeCase = c; renderPipeline(c, true); renderLedger(false); renderOrders();
}

async function run(text) {
  text = (text || $('#msg').value).trim();
  if (!text) return toast('Write or pick a complaint first');
  $('#run').disabled = true;
  const c = await engine.run({ text });
  activeCase = c; renderPipeline(c, false); renderLedger(); renderOrders();
  $('#run').disabled = false;
  if (c.status === 'reversed_self_caught') toast('Wrong approval caught and reversed');
}

async function testsUI() {
  const r = await runTests();
  $('#testTag').textContent = `${r.passed}/${r.total} passed · ${r.failure_oriented} failure-oriented`;
  $('#ttable').innerHTML = '<tr><th>ID</th><th>Kind</th><th>Input</th><th>Expected</th><th>Actual</th><th>Why it matters</th></tr>' +
    r.results.map((x) => `<tr class="${x.pass ? 'ok' : 'no'}"><td>${x.id}</td><td>${x.kind}</td><td dir="auto">${esc(x.text)}</td><td>${x.expect}</td><td>${x.actual}</td><td>${esc(x.note)}</td></tr>`).join('');
}

$('#chips').innerHTML = SAMPLES.map((s, i) => `<button class="chip ${s.trap ? 'trap' : ''}" data-i="${i}">${esc(s.label)}</button>`).join('');
$('#chips').querySelectorAll('button').forEach((b) => b.onclick = () => { const s = SAMPLES[b.dataset.i]; $('#msg').value = s.text; run(s.text); });
$('#run').onclick = () => run();
$('#msg').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run(); });
$('#clear').onclick = () => { engine = makeEngine(); activeCase = null; renderThresholds(); renderPipeline(null); renderLedger(); renderOrders(); toast('Session reset'); };
$('#runTests').onclick = testsUI;
$('#llmToggle').onclick = () => { llmOn = !llmOn; engine.useLlm = llmOn; setPill(); toast(llmOn ? 'LLM layer on' : 'LLM off, rules only'); };
$('#outage').onclick = () => { outage = !outage; setPill(); toast(outage ? 'Outage simulated. Run a complaint to see the fallback.' : 'Outage ended'); };
$('#audit').onclick = () => { const a = engine.audit(); toast(a.findings.length ? `${a.findings.length} refund(s) fail the audit` : `Audited ${a.scanned} refunds: clean`); };

renderThresholds(); renderPipeline(null); renderLedger(); renderOrders(); testsUI(); setPill();
fetch('/api/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'ping refund' }) }).then((r) => { llmOk = r.ok; setPill(); }).catch(() => { llmOk = false; setPill(); });


import('./stickman.js').then((m) => m.startStage(document.getElementById('stage'))).catch((e) => { const s = document.querySelector('.stage'); if (s) s.hidden = true; console.warn('3D stage unavailable', e); });
