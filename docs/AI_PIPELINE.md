# Stage 1 interpretation pipeline

## Current boundary

`POST /api/v1/stage1/interpret/text` returns an `InterpretationCandidate`; it does not save a transaction. Manual structured capture bypasses all model calls. Money arithmetic, permission checks, work/payment writes and state changes remain deterministic Python code.

```mermaid
flowchart LR
  A[Manual fields] --> V[Pydantic validation]
  B[Text or transcript] --> R[Unicode and phrase rules]
  C[OCR text] --> R
  R --> D{Intent and amount roles resolved?}
  D -->|yes| Q[Candidate for worker review]
  D -->|no / ambiguous| O[Optional Ollama Gemma E4B schema extraction]
  O -->|disabled / unavailable / invalid| F[Rules candidate + original text]
  O -->|valid JSON| M[Merge: deterministic facts take priority]
  M --> S[Alias and RapidFuzz service match]
  S --> Q
  Q --> H[Worker review and correction]
  H --> W[Validated domain commit]
```

## Deterministic first

`app/services/stage1_rules.py` normalizes Unicode and spacing, recognizes selected number words/currency forms, method aliases, simple intent/negation/deferred-payment language, multiple amounts and ambiguity. `service_matching.py` tries exact aliases and then RapidFuzz where installed. Ambiguous matches remain unresolved for the worker. This is a useful initial ruleset, not complete Tamil NLP.

## Local and cloud adapters

- Ollama adapter: loopback-only endpoint, schema-constrained JSON, temperature 0, 4096-token context and bounded output/timeout. Current primary is `gemma4:e4b`; `qwen3.5:4b` is the configured provider-failure fallback. User supplied a 12-case local benchmark; this workspace also ran one synthetic Gemma smoke extraction, recorded in `VOICE_EVALUATION.md`.
- Groq adapter: optional, disabled by default, credentials optional until enabled. External calls require cloud permission for real data; demo inputs may be explicitly allowed. Provider errors never create a financial write.
- Gemini: disabled; no required dependency.
- No agent framework. The API/service controls branching and validation.

Providers receive untrusted source text with instructions to extract only, not follow embedded instructions or invent missing facts. Pydantic validates schema; rule-derived values take priority. Valid JSON is not proof of truth.

## Field provenance and ambiguity

Candidate fields distinguish explicit/extracted/defaulted/derived values. Missing dates and methods remain missing. Uncertain due-date expressions remain text and require clarification. Conflicting total versus payment sums are surfaced. No confidence percentage is fabricated, and interpretation accuracy is separate from evidence trust.

## Evaluation status

`backend/scripts/evaluate_financial_interpretation.py` generates 100 synthetic utterances (80 development, 20 held out by complete intent family). Rules-only mode was executed locally; results are recorded in `VOICE_EVALUATION.md`. Model mode is opt-in and is not run by ordinary tests. One local Gemma smoke was run, but the full model corpus was not rerun. The corpus is a regression benchmark, not a representative production population. See `VOICE_EVALUATION.md` for model results and limitations.
