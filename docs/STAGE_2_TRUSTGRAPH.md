# Stage 2 TrustGraph — minimum implementation

Updated 2026-12-17. This document describes the implemented deterministic Stage 2 consumer, not an income certification or fraud model.

## Architecture and boundaries

```mermaid
flowchart LR
  M[Expo mobile / Stage 1 UI] --> A[FastAPI Stage 1 services]
  A -->|same PostgreSQL transaction| D[(PostgreSQL claims + outbox)]
  D --> W[In-process durable Stage 2 worker]
  W --> N[Normalized observations]
  W --> G[Relationships + findings + actions]
  W --> S[Versioned assessment snapshot]
  S --> O[financial.reconciliation.updated outbox]
  O --> C[Future Stage 3 / 4 consumers]
  A --> I[Worker-scoped Stage 2 API and mobile Inbox]
```

The consumer uses PostgreSQL `FOR UPDATE SKIP LOCKED`, transactional writes, event schema checks, bounded retries and per-worker ownership references. The worker is enabled by `KANAKKU_ENABLE_STAGE2_WORKER` (default on); tests disable background consumption and invoke the same consumer directly. A crash leaves a reclaimable `PROCESSING` event after its lease expires. Unsupported schemas fail with a stored diagnostic instead of being acknowledged.

## Migrations and principal tables

Additive migrations `0012`–`0021` add normalized source/evidence observations, payment identity and claim links, relationships, findings, versioned snapshots, inbox actions/responses, household declarations, bounded cash-origin proposals, platform settlement components, dairy unit rates, construction services, match rejection state and RLS for subsequently created tables. Existing Stage 1 rows remain in place.

| Concern | Tables |
|---|---|
| Stage 1 source and claims | `source_observations`, `work_events`, `work_line_items`, `payment_claims`, `allocation_claims`, `expense_claims`, `money_movements` |
| Stage 2 normalized records | `stage2_normalized_observations`, `stage2_evidence_observations`, `stage2_payment_identities`, `stage2_payment_claim_links`, `stage2_payment_observation_links` |
| Graph and review | `stage2_relationships`, `stage2_integrity_findings`, `income_inbox_actions`, `income_inbox_action_responses` |
| Delivery and output | `stage2_outbox_events`, `stage2_assessments` |
| Household | `household_profiles`, `household_members`, `household_income_declarations`, `household_debt_declarations`, `household_expense_declarations` |

`stage2_payment_identities` identify reported movements, not issuer-verified payments. An OCR receipt attached to a specific payment claim and an imported CSV row can establish one reported movement when reference, amount, incoming direction and successful receipt context agree. The user-supplied sources retain limited assurance. Equal amount/date alone never merges payments; competing claims with one reference remain possible matches.

`POST /api/v1/stage2/payment-matches/{identity_id}/reject` lets the worker reject an imported CSV-to-payment relationship. The original observation and relationship remain inspectable with `REJECTED` state; reassessment removes the established amount while preserving the reported claim. Repeating the rejection is idempotent. The mobile TrustGraph offers this action on a matched CSV node with a written reason.

## Events and processing

The Stage 1 service commits claims and their initial outbox events atomically. The consumer handles:

- `financial.claim.committed`, `financial.claim.corrected`, `financial.claim.voided`, `payment.allocation.proposed`
- `evidence.attached`
- `counterparty.responded`
- `source.observation.imported`
- `cash.origin.proposed`
- `financial.reconciliation.updated` as a downstream notification (not reprocessed into itself)

Representative work event (IDs shortened for readability):

```json
{
  "event_id": "<stable-event-uuid>", "schema_version": 1,
  "event_type": "financial.claim.committed", "worker_id": "<worker-uuid>",
  "aggregate_type": "WORK_EVENT", "aggregate_id": "<work-uuid>",
  "payload": {
    "worker_id": "<worker-uuid>", "capture_id": "<capture-uuid>",
    "work_event_id": "<work-uuid>", "source_observation_ids": ["<source-uuid>"],
    "payment_claim_ids": ["<cash-claim-uuid>", "<upi-claim-uuid>"],
    "claim_version": 1, "unresolved_fields": []
  }
}
```

The actual writer payload is versioned in the Stage 1 service; consumers should treat the event ID as the delivery idempotency key and retrieve detailed current/retained source records by worker-scoped IDs. The event intentionally avoids embedding raw audio or image bytes.

On evidence attachment, the worker loads the protected file, runs the existing RapidOCR parser, persists raw OCR text and normalized amount/direction/status/reference/payer/payee/date, then compares these observations with the claim version. A discrepancy creates a finding and an Inbox action; neither value is overwritten. A successful-looking user-supplied screenshot yields limited corroboration only, never issuer authenticity.

The existing work acknowledgment remains available. `POST /api/v1/stage1/work-events/{work_id}/payments/{payment_id}/confirmation-links` creates a scoped link for one allocated payment. Its response remains a separate anonymous customer assertion and a limited possible relationship to the reported payment identity. It never adds a receipt or raises the payment to issuer-verified support. The relationship is reconstructed if the response event is consumed before initial work assessment.

## Reconciliation output and API

`GET /api/v1/stage2/work-events/{work_event_id}/snapshot` returns the latest worker-authorized, aggregate-versioned JSON snapshot. It contains work value, received and pending values, payment claim and identity references, source/evidence observations, P/A/E dimensions, limitations, open findings, separate expenses and platform settlement components. New assessments upsert by `(worker_id, aggregate_type, aggregate_id, aggregate_version)` and emit a content-addressed `financial.reconciliation.updated` event when evidence or source relationships change. `GET /api/v1/stage2/graph` lists assessed work; `GET /api/v1/stage2/graph/{work_event_id}`, `/graph/worker`, and `/graph/household` expose scoped persisted relationships. The Expo TrustGraph canvas draws selectable typed nodes and colored or dashed relationships with zoom controls and a text alternative. It does not label claims as verified.

`GET /api/v1/stage2/inbox` returns scoped open actions. `POST /api/v1/stage2/inbox/{action_id}/responses` records an idempotent, version-checked worker response; it does not mutate the original financial claim. A response scoped to a work item or its payment triggers a new deterministic assessment pass in the same transaction and emits an idempotent `financial.reconciliation.updated` notification referencing the resulting snapshot. Response history is included in that snapshot and exposed as a separate TrustGraph node. `GET /api/v1/stage2/relationships/{aggregate_id}` exposes the scoped persisted relationships. `GET /api/v1/stage2/outbox` exposes worker-visible delivery status and bounded error codes.

P/A/E are deliberately small deterministic dimensions: payment occurrence, attribution and economic purpose. The current values are declared-only (1) or limited user-supplied document corroboration (2); there is no strong (3) score because there is no issuer-authenticated source adapter. Conflicts are separate from evidence gaps. No fraud probability, credit score or lending decision is computed.

## Occupation integrity checks

- **Delivery:** base + incentives = gross; gross − deductions = net are validated at the API and database boundary. Stage 2 counts the reported net receipt once and creates a review finding if receipts exceed the net settlement.
- **Dairy:** quantity × declared unit rate can be compared with the agreed amount. A mismatch creates a contextual review action; adjustments may explain it.
- **Tailoring and other work:** work value, completion, payment allocation and pending amount remain separate. No universal price or hours threshold is applied.

## Cash origin

`POST /api/v1/stage2/cash-origin/proposals` records a worker-proposed link from a cash deposit to received cash payment claims. It locks the worker row, validates owned source records, prevents reuse beyond payment/deposit capacity, uses a request ID and emits `cash.origin.proposed`. The relationship is marked `WORKER_PROPOSED`; it is not proof and the deposit is not income.

## RBI household capture and policy screen

`POST /api/v1/stage2/household-assessments` stores a period, lender category, household scope, earning status, income declarations, debt obligations and expenses. Linked members need consent. Internal transfers remain stored as declarations but are excluded from aggregate earnings; future income from the proposed financed activity is excluded. Unknown amounts remain unknown.

The deterministic policy screen applies the ₹3,00,000 annual household-income threshold and a 50% combined monthly principal-and-interest repayment ceiling (including applicable proposed debt); stricter lender configuration can reduce the cap. Missing or incomplete debt declarations remain unknown; an explicit zero principal/interest declaration is required to represent known zero debt. Household consumption is reported separately for residual cash flow and is not deducted from the ratio denominator. Results are informational, not approval. See [RBI NBFC Directions, 2025](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12957), [RBI Commercial Bank Directions, 2025](https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13156), and [RBI microfinance FAQ](https://www.rbi.org.in/Scripts/FAQDisplay.aspx?Id=147). Production use requires lender-specific regulatory review.

## Verified and incomplete source adapters

| Source | State | Boundary |
|---|---|---|
| Manual / voice Stage 1 claims | LOCAL_VERIFIED | Worker declarations; voice integration uses the existing local ASR/interpreter pipeline. |
| RapidOCR evidence | LOCAL_VERIFIED with synthetic parser input | Observation persistence and mismatch action tested; varied real receipt OCR quality not established. |
| Customer acknowledgment | API lifecycle tested | Scoped link response is a customer assertion, not independent payment proof; second-device QR still unverified. |
| CSV import | LOCAL_VERIFIED | User-supplied row observations retain import provenance and need classification; no automatic income creation. |
| Household capture | LOCAL_VERIFIED | Own/consented member declarations and calculation persist; no credit decision. |
| Cooperative / bank / platform records | SIMULATED or USER_SUPPLIED only | No live issuer API/Account Aggregator credentials or authorized organization adapter is connected. |
| Meta WhatsApp | LIVE_VERIFIED for test messaging | The configured test sender passed provider readiness, Meta callback verification succeeded, and the user confirmed a real inbound `Hi` received a generic reply. Some additional send attempts returned Meta error `131030`. The temporary Quick Tunnel is runtime-only; linked financial writes are not canonical Stage 1 capture and remain disabled. |

## Deliberate limitations

- No full Stage 2 fraud engine, canonical issuer payment matching, perceptual image matching, network graph database, ML risk score or automated claim rejection.
- Household data are not verified against government or lender sources; a short observed period is not a complete annual assessment.
- `INCOME_INBOX` mobile route handles Stage 2 actions, but legacy sync, receivable and import queues are not yet unified.
- Existing Stage 3/4 views still read legacy records; use the versioned snapshot API for demonstrations and do not present legacy totals as reconciled income.
- The worker TrustGraph is a persisted relationship inspector, not a reviewer workbench: it does not provide privileged cross-worker/admin review, manual canonical-payment merge decisions, or issuer-authenticated payment matching.
- Physical phone recording and second-device customer QR flow have not been verified in this environment.
