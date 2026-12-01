<div align="center">

# ردّ · Radd

**The refund agent that shows its work, and fixes its own mistakes.**

[![Live demo](https://img.shields.io/badge/live-radd--refund--agent.pages.dev-ef233c?style=for-the-badge)](https://radd-refund-agent.pages.dev/)
[![Tests](https://img.shields.io/badge/tests-18%2F18%20passing-4ade80?style=for-the-badge)](#tests)
[![Failure tests](https://img.shields.io/badge/failure--oriented-11-ef233c?style=for-the-badge)](#tests)
![Deps](https://img.shields.io/badge/dependencies-0-111?style=for-the-badge)
![LLM](https://img.shields.io/badge/D1%20LLM-Groq%20gpt--oss--20b%20%2B%20rules%20fallback-7aa7ff?style=for-the-badge)
![Cost](https://img.shields.io/badge/hosting-free%20plan-lightgrey?style=for-the-badge)

<img src="docs/stickman.gif" alt="A 3D stickman walks a complaint into the decision gate, the gate approves it, the verifier reverses it, and the stickman walks back" width="880">

<sub>Live 3D scene (Three.js, rigged stickman). A complaint walks in, D3 approves, D4 catches the contradiction and reverses it, and the stickman walks it back. Same loop plays at the top of the live site.</sub>

StudentChakra hackathon: **Agents that act. Systems that answer.** (Accountable Agents)
Track 04, Community & operations: *Messages nobody answers.*

[**Open the live app**](https://radd-refund-agent.pages.dev/) · [Demo video](https://radd-refund-agent.pages.dev/demo.mp4) · [Decision Map](#decision-map) · [Accountability Layer](#accountability-layer)

<img src="docs/hero.png" alt="Radd hero and intake" width="880">

</div>

## The pitch

A one-person online shop gets refund and complaint messages in Arabic, English and a mix of both, and nobody answers them fast. When someone does, the reasoning is lost: why was this customer refunded and that one refused?

Radd reads a free-typed complaint, makes four typed decisions, moves money through an idempotent order API, then **re-checks its own action and reverses it if it was wrong**. Every step is a ledger row with type, approach, inputs, evidence, confidence, actor and timestamp. A human can override any decision, and the override sits next to the original.

It is built to fail honestly: unclear messages, missing order numbers, expired windows, large amounts and an LLM outage all end in a question to the customer or a human, never a silent guess.

<img src="docs/ledger-self-catch.png" alt="Ledger showing the agent reversing its own refund" width="880">

*Above: the 45-day trap. The order record says delivered 2 days ago, the customer says 45. The rules pass and the agent refunds 210 USD. The verifier then flags `TEMPORAL_CONTRADICTION`, reverses the refund, and both steps stay in the ledger.*

## Try it in 60 seconds

1. Open https://radd-refund-agent.pages.dev/
2. Tap the red **Trap: customer lies about dates** chip. Watch D1 to D4 fire, then open the **Decision ledger**.
3. Tap **Simulate LLM outage** and run **Clean refund**. The ledger records "LLM unavailable, fell back to rules" and the agent still decides.
4. In the ledger, pick **Override…** on a case. The human decision appears beside the agent's original. Press **Undo refund** on an approved one.
5. Paste your own complaint, in Arabic or English.

## Quickstart (local)

```bash
git clone https://github.com/Alouakhalid/radd && cd radd
node tests/run.mjs                 # 18 tests, no dependencies, Node 18+
GROQ_API_KEY=... node server.mjs   # http://localhost:8080 ; without a key D1 runs on rules only
```
The static UI is in `public/`. The LLM call is a server-side function (`functions/api/classify.js`, a Cloudflare Pages Function) so the API key never reaches the browser. Deploy: `npx wrangler pages deploy public --project-name <name>` and set `GROQ_API_KEY` as a secret.

## How it works

```
complaint (Arabic / English / mixed)
   │
   ▼
D1  Intent ─────── Groq LLM (gpt-oss-20b): intent + confidence + evidence span
   │               guarded by the rules classifier; falls back to rules on any failure
   ▼
D2  Policy ─────── 8 deterministic rules, each with input, observed, expected, pass/fail
   ▼
D3  Gate ───────── rules + confidence gate → auto_approve | request_more_info | escalate
   ▼
    Action ─────── mock order API, idempotency key per call, refund and reverse
   ▼
D4  Verifier ───── re-checks the executed action against the order record and the message
   ▼
    Ledger ─────── append-only; override and undo are new rows, never deletions
```

| File | What it is |
|---|---|
| `public/engine.mjs` | All logic: D1 to D4, mock order API, ledger, tests. Runs in the browser and Node. |
| `functions/api/classify.js` | D1 LLM call (Groq), server-side, 7 s timeout. |
| `public/stickman.js` | The hero scene: procedurally rigged 3D stickman in Three.js (vendored in `public/vendor`). Pauses off-screen, caps pixel ratio, still frame under reduced-motion. |
| `public/app.js`, `index.html`, `style.css` | UI. Visual direction from Superdesign's *Red Noir Style*. |
| `tests/run.mjs` | Runnable test file that prints the results table below. |

## Decision Map

| # | Decision | Type | Approach | Why this approach |
|---|---|---|---|---|
| D1 | What does the customer want? | Classification | Groq LLM returns intent, confidence and an exact evidence span. The rules classifier cross-checks it. | Free-typed Arabic and English is fuzzy, which is what LLMs are good at. But LLM output is untrusted: it is schema-checked, the evidence must be a real substring of the message, negation caps confidence at 0.4, and disagreement with the rules caps it at 0.7. |
| D2 | Does policy allow it? | Rule check | 8 deterministic rules (R1 to R8), each inspectable | Money rules must be exact and identical on every run. No model should decide whether 14 days has passed. |
| D3 | What do we do? | Gate | Rules + confidence gate: auto-approve at confidence ≥ 0.85 and amount ≤ 250 USD; ask below; escalate under 0.55, on any failed hard rule, or over the ceiling. Sliders in the UI. | A wrong auto-refund costs money. A wrong escalation costs minutes. The gate leans toward a human when unsure. |
| D4 | Was the action right? | Verification | Rule-based post-action check against the order record | Catches a mistake the earlier steps cannot see: stated dates that contradict the record. |

## Accountability Layer

**Data sources and state**
- The mock order API is the only source of truth for order facts. The agent state is the ledger plus each order's refunded flag. Nothing else persists. The LLM sees only the complaint text, never order data.

**Permissions**
- The agent may issue a refund only through the order API, only up to 250 USD, only for a resolved order that passes R1 to R8. It cannot edit orders, refund excluded categories (gift cards, digital goods), or refund twice.
- The LLM can only suggest an intent. It cannot trigger an action by itself: every action passes D2 and D3.

**Thresholds** (all visible, adjustable in the UI, and logged when changed)
- Auto-approve confidence 0.85 · escalate floor 0.55 · amount ceiling 250 USD · delivery window 14 days · verifier date drift 7 days.

**Human escalation**
- Low confidence, a failed hard rule, an amount over the ceiling, an unclassifiable message, or an LLM answer the guards reject. Between the thresholds the agent asks the customer for what is missing.

**Recovery and undo**
- Every refund carries an idempotency key, so a retry cannot pay twice.
- Every refund can be reversed by the verifier or a human. Reversals are ledger rows.
- A human override is stored next to the original decision. Both stay visible.
- LLM failure (timeout, HTTP error, invalid JSON, low confidence, quota) falls back to rules and writes a ledger row saying so.

## Recorded example: a wrong decision caught and recovered

Test `F04`. Complaint: *"Order RD-1047. It has been 45 days since I got the set and the plates are still chipped. I want my money back."*

1. The order API says delivered **2 days ago**. D1 reads refund at 0.99, D2 passes 8/8, D3 auto-approves, and 210 USD is refunded.
2. D4 compares the message with the record. The customer states 45 days, the record says 2, so the verifier raises `TEMPORAL_CONTRADICTION`.
3. The refund is reversed through the API. Ledger row verification (failed) and row reversal are written. The case shows **reversed, self caught**.

Reproduce it live with the **Trap: customer lies about dates** chip.

## Tests

`node tests/run.mjs` prints this table and exits non-zero on any failure. The same suite runs in the page under **Test evidence**. LLM tests use injected mock providers, so they are deterministic and need no key.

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
| L01 | failure | auto_approve | auto_approve | PASS | LLM down: fell back to rules, which still decide (rules say auto_approve). Expect the ledger to show the fallback row. |
| L02 | failure | auto_approve | auto_approve | PASS | LLM quotes evidence that is not in the message: confidence capped at 0.45, below the floor, so the rules classifier decides and the fallback is logged. |
| L03 | failure | auto_approve | auto_approve | PASS | LLM returns junk: schema check fails, rules take over and the fallback is logged. |
| L04 | pass | auto_approve | auto_approve | PASS | LLM and rules agree: LLM result used, shown in the ledger. |

18/18 passed, 11 failure-oriented

Failure-oriented tests (11): `F01` to `F08` and `L01` to `L03`. They cover a missing order id, unclassifiable text, an expired window, the 45-day wrong decision, negation, a double refund, an over-ceiling amount, an LLM outage, an LLM that invents evidence, and an LLM that returns junk.

## Limitations

- The order API is a mock with 12 seeded orders in memory. A reload resets state. No real money moves.
- D1 quality depends on the LLM. Egyptian dialect works in testing, but sarcasm and mixed-language edge cases are weak spots. The rules fallback is a keyword model and is more limited.
- The Groq key has a daily request cap and a per-minute token cap. When it is hit, Radd falls back to rules and says so in the ledger.
- The verifier only checks stated durations against the record. It does not detect other lies (wrong item, staged damage).
- Escalation writes a ledger row. It does not yet notify a real person.
- The LLM sees raw customer text. A production deployment would redact personal data first.

## Pilot

Next step: a one-person Instagram or Shopify clothing or home-goods shop in Egypt, where the owner answers WhatsApp and Instagram complaints in Arabic. Radd runs in shadow mode for two weeks. It drafts decisions, the owner approves or overrides, and the override rate sets the thresholds. No pilot partner is named yet.

## Build trail

Built on 1 December 2026 for the submission deadline. Commits show the order: engine and mock API, UI, tests and deploy, the Groq layer with fallback, then the redesign. Design direction from [Superdesign Red Noir Style](https://superdesign.dev/library/red-noir-style) (red `#ef233c` accent, shiny conic-border CTA, parallax stars, gradient-blur header, stroke type, glass cards).
