# Radd (ردّ): a refund agent that answers on the record

Live: https://radd-refund-agent.pages.dev/ · Hackathon: Agents that act. Systems that answer. (Accountable Agents) · Track 04, Community & operations: "Messages nobody answers".

## Problem
A one-person online shop gets refund and complaint messages in Arabic, English and a mix of both. Nobody answers them fast, and when someone does, the reasoning is lost: why was this one refunded and that one refused? Radd reads a free-typed complaint, decides, acts on a mock order API, and writes every step to a ledger a human can audit, override and undo.

Demo video (captions burned in, 60s): https://radd-refund-agent.pages.dev/demo.mp4 (also `public/demo.mp4` in this repo).

Try it: open the live URL, paste any complaint (or tap a sample chip, including the red "trap" chips), and watch four decisions fire in order. No API key is used. The core is deterministic code, so results are reproducible. The LLM layer is off and not required (see Limitations).

## Architecture
```
complaint text
   │
   ▼
D1 Intent ──── structured model: intent + confidence + evidence span
   ▼
D2 Policy ──── 8 deterministic rules, each shows inputs, expected value, pass/fail
   ▼
D3 Gate ────── rules + confidence gate → auto_approve | request_more_info | escalate
   ▼
Action ─────── mock order API, idempotency key per call, refund + reverse
   ▼
D4 Verifier ── re-checks the executed action against the order record and the message
   ▼
Ledger ─────── append-only rows: type, approach, inputs, evidence, confidence, actor, timestamp
```
Files: `public/engine.mjs` (all logic, runs in browser and Node), `public/app.js` + `index.html` + `style.css` (UI), `server.mjs` (static server), `tests/run.mjs`.

## Decision Map
| # | Decision | Type | Why this approach |
|---|---|---|---|
| D1 | What does the customer want? | Structured classifier (keyword/pattern model, Arabic + English) returning intent, confidence and the exact evidence span | Language is fuzzy. Confidence and the quoted span let the gate and a human judge it. Negation ("I do not want a refund") cuts confidence to 0.4. |
| D2 | Does policy allow it? | Deterministic rules R1-R8 | Money rules must be exact, inspectable and identical every run. Each rule shows observed vs expected. |
| D3 | What do we do? | Rules + confidence gate with visible thresholds (auto ≥ 0.85, escalate < 0.55, amount ≤ 250 USD, window 14 days; sliders in the UI) | A wrong auto-refund costs money, a wrong escalation costs minutes. The gate leans toward humans when unsure. |
| D4 | Was the executed action right? | Rule-based verifier after the action | Catches a mistake the earlier steps could not see (below). |

## Accountability Layer
- **Data sources and state:** the mock order API is the only source of truth for order facts. Agent state is the ledger plus the order table (refunded flag). Nothing else persists.
- **Permissions:** the agent may only issue a refund through the order API, only up to the ceiling, only for a resolved order that passes R1-R8. It cannot edit orders, refund excluded categories, or refund twice.
- **Thresholds:** auto-approve confidence 0.85, escalate floor 0.55, amount ceiling 250 USD, delivery window 14 days, verifier date drift 7 days. All logged with each gate decision.
- **Human escalation:** low confidence, any failed hard rule, over the ceiling, or unclassifiable text goes to a human reviewer. Between the thresholds the agent asks the customer for what is missing.
- **Recovery and undo:** every refund carries an idempotency key, so a retry cannot double-pay. Every refund can be reversed (by the verifier or a human). Reversals are new ledger rows, never deletions. A human override is stored next to the original decision, and both stay visible.

## Recorded example: a wrong decision caught and recovered (test F04)
Complaint: "Order RD-1047. It has been 45 days since I got the set and the plates are still chipped. I want my money back."
1. The order API says delivered 2 days ago, so D2 passes 8/8, D1 reads refund at 0.97, D3 auto-approves, and 210 USD is refunded.
2. D4 compares the message to the record. The customer states 45 days, the record says 2. The verifier flags TEMPORAL_CONTRADICTION.
3. The refund is reversed through the API and ledger rows #5 (verification: failed) and #6 (reversal) are written. The case shows "reversed, self caught".
Trigger it live: tap "Trap: customer lies about dates".

## Tests
Run `node tests/run.mjs` (Node 18+, no dependencies). 14 tests, 8 failure-oriented. The same suite runs in the UI under "Tests".

| id | kind | expected | actual | result | note |
|---|---|---|---|---|---|
| T01 | pass | auto_approve | auto_approve | PASS | clean refund inside the window |
| T02 | pass | auto_approve | auto_approve | PASS | Arabic damage claim |
| T03 | pass | escalate | escalate | PASS | replacement on a used item: condition rule blocks, human decides |
| T04 | pass | request_more_info | request_more_info | PASS | not delivered yet: the agent asks instead of guessing |
| T05 | pass | escalate | escalate | PASS | warranty with two prior claims |
| T06 | pass | escalate | escalate | PASS | gift card exclusion |
| F01 | failure | request_more_info | request_more_info | PASS | no order id: the agent cannot act without one |
| F02 | failure | escalate | escalate | PASS | unclassifiable: honest "I do not know" |
| F03 | failure | escalate | escalate | PASS | outside the 14-day window |
| F04 | failure | reversed_self_caught | reversed_self_caught | PASS | WRONG DECISION: API says 2 days, customer says 45. Auto-approved, then the verifier reverses it. |
| F05 | failure | escalate | escalate | PASS | negation: classifier confidence is cut to 0.4, below the floor, so a human gets it |
| F06 | failure | escalate | escalate | PASS | already refunded: double-refund guard |
| F07 | failure | escalate | escalate | PASS | 480 USD is above the auto-approval ceiling |
| F08 | failure | auto_approve | auto_approve | PASS | control: terse but unambiguous |

14/14 passed, 8 failure-oriented

## Limitations (honest list)
- D1 is a keyword and pattern classifier, not an LLM. It handles common Egyptian Arabic and English phrasing, but unusual wording drops confidence and escalates rather than guessing. Mixed-language and sarcasm are weak spots.
- The order API is a mock with 12 seeded orders, held in memory. Reloading resets state. It is not connected to a real store.
- The verifier only checks stated durations against the record. It does not catch other lies (wrong item, fake damage).
- Money is simulated. No real payment is made.
- Escalation creates a ledger row; there is no inbox or notification to a real person yet.
- The optional LLM layer is intentionally not wired in. If added, it would only replace D1's classifier; D2-D4 would stay deterministic.

## Build trail
Built on 1 Dec 2026 for the hackathon deadline: engine first (commits in this repo), then UI, tests, deploy to Cloudflare Pages free plan.
Next pilot: a one-person Instagram/Shopify clothing or home-goods shop in Egypt (single owner answering WhatsApp and Instagram complaints in Arabic). Radd would sit in shadow mode for two weeks: it drafts decisions, the owner approves or overrides, and the override rate sets the thresholds. Pilot contact: to be named by the team before submission.
