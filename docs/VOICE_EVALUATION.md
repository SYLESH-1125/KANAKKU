# Voice and interpretation evaluation plan

## Current measured results

No actual ASR or local Qwen benchmark has been run in this workspace: `faster-whisper` was not installed, its model weights were not downloaded, and Ollama is not installed. Do not report accuracy, latency or memory numbers as if measured.

## Required synthetic corpus

Prepare at least 30 short, consented or synthetic utterances before enabling the finale voice demo:

- 10 English, 10 Tamil, 10 Tamil-English code-switched.
- Work value, split cash/UPI, number words, multiple payment amounts, names, services, delayed balance, later settlement, advance, expense, cash deposit, personal transfer, merchant collection, negation, overpayment conflict, short/silent/noisy clips.
- Each row stores a synthetic ID, language, reference transcript, intent, customer/service where applicable, agreed amount in paise, payments/methods, expected outstanding, and fields that must remain unknown.
- Keep raw audio synthetic/consented and out of normal logs.

## Compare the same transcript inputs

1. Deterministic rules only.
2. Local Qwen structured extraction where rules report ambiguity.
3. Optional Groq only when configured; ordinary tests must not call it.

Track English word error rate, Tamil character error rate where appropriate, amount role accuracy, method accuracy, intent accuracy, customer/service exactness, end-to-end confirmed field accuracy, cold model load, warm latency and peak memory. Record machine/model versions and corpus revision. Do not optimize average WER at the cost of wrong financial amount roles.

## Acceptance gates

- No fabricated received payment from “not paid yet” or “pay later”.
- ₹1,500 total + ₹500 cash + ₹400 UPI yields candidate ₹600 balance, exact due date unresolved.
- Conflicting totals are flagged, never silently adjusted.
- Every candidate is editable and reviewed before commit.
- If ASR, Qwen or cloud fails, preserve transcript/source and offer manual form.
