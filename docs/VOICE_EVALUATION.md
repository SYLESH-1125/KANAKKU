# Voice and financial interpretation evaluation

## User-run local model benchmark (12 cases)

The user supplied this benchmark using identical revised instructions, constrained JSON Schema, temperature 0, thinking disabled, 4096-token context and 12 financial cases. Values below are reported by the user and were not rerun in this workspace.

| Model | Intent | Receipt extraction | Combined | First response | Warm average | GPU placement |
|---|---:|---:|---:|---:|---:|---:|
| Qwen 3.5 4B | 12/12 (100%) | 75% | 9/12 (75%) | 7.28s | 1.17s | 100% |
| Gemma 4 E4B | 12/12 (100%) | 83.3% | 10/12 (83.3%) | 8.55s | 0.51s | 100% |
| Qwen 3.5 9B Q4_K_M | 10/12 (83.3%) | 83.3% | 8/12 (66.7%) | 13.28s | 2.26s | 55%; 45% CPU offload |

Development choice: `gemma4:e4b` primary; `qwen3.5:4b` provider-failure fallback; 9B is deprioritized. Model correctness matters more than valid JSON. Raw model failures observed: Gemma included a future ₹600 and a ₹300 expense as received; Qwen 4B included an expense, omitted a personal gift receipt and lost an explicit Tamil cash method; Qwen 9B included an expense, collapsed a split-payment intent, invented ₹1 for an amount-unknown receivable settlement, and misclassified an unknown credit. These were raw extraction failures, not persisted-ledger outcomes.

## Reproducible 100-case corpus

`backend/scripts/evaluate_financial_interpretation.py` produces 100 labelled synthetic cases: 80 development examples and 20 held out by complete intent families. It covers work receipts, split receipts, future balances, expenses, personal and own-account movements, deposits, advances, unknown settlements, refunds, negation, platform settlement, dairy quantities, language variation and prompt-injection text.

Rules-only execution in this workspace:

- Intent accuracy: 75/100 overall; 19/20 held out.
- Macro-F1 for validated intent: 0.680 overall; 0.978 held out (small held-out set; interpret cautiously).
- Exact reported-receipt total: 89/100 overall; 20/20 held out.
- False excess received amount versus labels: 0/100 overall and 0/20 held out after amount-role and instruction-text safeguards were added. Exact receipt extraction is still imperfect (11 cases differ from labels).
- False receipt on cases labelled no receipt: 0/52. `tests/unit/test_financial_evaluation_corpus.py` checks this explicitly.
- Model output, persistence and audio are not involved in rules mode. Runtime about 0.1 ms median / 0.3 ms p95 for the parser, not model latency.

## Local integration checks (2026-12-17)

- Ollama loopback and one `gemma4:e4b` structured extraction were exercised with synthetic text. Gemma returned `unknown` intent and no payments; the deterministic validator retained the correct work intent, ₹1,500 agreed value and ₹500 cash + ₹400 UPI receipts. This is a single smoke case, not a new benchmark.
- Faster Whisper Small was initialized from the offline cache and then run against one short Windows `en-IN` synthetic TTS WAV (11.5 seconds). Transcript: “Lakshmi Blau's stitching total 1500 rupees. Received 500 cash and 400 UPI. 600 is due next week.”
- On that transcript, deterministic extraction kept ₹1,500 agreed, ₹500 CASH and ₹400 UPI, preserved `next week` as an unresolved due date, and did not turn the ₹600 future balance into a receipt. `service` and `customer` remain unresolved because ASR rendered “blouse” as “Blau's”; worker review is required.
- This was not a human recording and does not establish Tamil, code-switching, noise robustness, WER/CER, latency distribution or mobile-to-server recording quality.
- The first decode exposed `faster-whisper==1.2.1` versus `av==19.1.0` incompatibility (`metadata_errors` removed in PyAV 19). The project now constrains `av>=11,<19`; local isolated runtime uses PyAV 18.1.1. The official upstream source has the compatibility change on its main branch, but the pinned project release remains 1.2.1 ([upstream issue](https://github.com/SYSTRAN/faster-whisper/issues/1738), [upstream fix](https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/audio.py)).

Run the deterministic baseline (no Ollama call):

```powershell
Set-Location "C:\Users\SANJAY S\Downloads\kanakku\backend"
$env:PYTHONPATH = (Resolve-Path ".venv\Lib\site-packages").Path + ";" + (Resolve-Path ".tools\site-packages").Path
..\.tools\python313\python.exe scripts\evaluate_financial_interpretation.py --mode rules --output "$env:TEMP\kanakku-rules-evaluation.json"
```

Explicitly run Gemma only when you want the model loaded:

```powershell
..\.tools\python313\python.exe scripts\evaluate_financial_interpretation.py --mode ollama --model gemma4:e4b --output "$env:TEMP\kanakku-gemma-evaluation.json"
```

Qwen fallback comparison:

```powershell
..\.tools\python313\python.exe scripts\evaluate_financial_interpretation.py --mode ollama --model qwen3.5:4b --output "$env:TEMP\kanakku-qwen4b-evaluation.json"
```

The model mode records raw and validator output side by side and must be run separately per model. It does not persist claims. GPU/CPU residency is not reported by this Python client and must be captured from the Ollama runtime. The harness does not yet calculate transcription WER/CER, clarification quality, or end-to-end persistence safety; no result for those measures is claimed.

## Required next evaluation

Record 30 consented or synthetic audios (10 English, 10 Tamil, 10 code-switched), compare reference transcripts and extracted roles, and report WER/CER, amount-role and method accuracy, intent confusion, field omissions, overstatement/false receipt, cold/warm latency, and memory. The single synthetic English TTS run above is only a wiring/safety smoke check. Separately test the API commit and worker-confirmation boundary against a disposable PostgreSQL database. The 12-case user benchmark and this synthetic corpus are engineering signals, not production accuracy guarantees.
