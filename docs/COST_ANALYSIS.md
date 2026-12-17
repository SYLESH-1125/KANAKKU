# KANAKKU Stage 1 planning cost model

Planning estimate in USD, based on public provider pricing checked 2026-12-17. This does not include AWS compute, a hosted PostgreSQL instance, taxes, egress, backups, monitoring, or engineering time. Those require a region and deployment size; the current application is using a local development database and local file store. Do not treat “local inference” as free infrastructure.

## Workload assumptions

| Input | Hackathon | Early pilot | Growth |
|---|---:|---:|---:|
| Workers | 10 | 100 | 1,000 |
| Captures per worker per day | 3 | 3 | 3 |
| Captures per month (30-day month) | 900 | 9,000 | 90,000 |
| Voice share; average duration | 40%; 12 seconds | 40%; 12 seconds | 40%; 12 seconds |
| Documents share; average file | 20%; 0.5 MB | 20%; 0.5 MB | 20%; 0.5 MB |
| Model escalations | 20% of captures; one call | 20%; one call | 20%; one call |
| Model request size | 1,500 input + 400 output tokens | same | same |
| Retry allowance | 5% of model requests | 5% | 5% |
| Evidence retention used for estimate | 12 months | 12 months | 12 months |
| DB writes | ~8 rows/capture plus outbox/source rows | same | same |

These are scenarios, not measured user behavior. Local capture, queue delivery and retries can alter the effective volume.

## Optional Groq interpretation estimate

The current Groq model page lists `openai/gpt-oss-20b` at **$0.17/1M input tokens and $0.36/1M output tokens**; the supported-model catalogue lists the same model and developer-plan rate limits. Structured JSON Schema output is supported. Pricing and quota can change; verify the provider console before enabling billing. Sources: [Groq GPT-OSS 20B model page](https://console.groq.com/docs/model/openai/gpt-oss-20b), [Groq supported models](https://console.groq.com/docs/models), [Groq structured outputs](https://console.groq.com/docs/structured-outputs).

| Scenario | Effective calls/month (including 5% retries) | Input tokens | Output tokens | Estimated Groq spend |
|---|---:|---:|---:|---:|
| Hackathon | 189 | 283,500 | 75,600 | **$0.08** |
| Early pilot | 1,890 | 2,835,000 | 756,000 | **$0.75** |
| Growth | 18,900 | 28,350,000 | 7,560,000 | **$7.54** |

Formula: `input_tokens × $0.17 / 1,000,000 + output_tokens × $0.36 / 1,000,000`. If Groq were called for every capture instead of the rules-first 20% escalation, estimated monthly spend would be about $0.38 / $3.77 / $37.71. This remains a token-only estimate, not a quote. No free quota is assumed; free-tier limits/eligibility are not relied upon.

## Other components

| Component | Hackathon | Pilot | Growth | Notes |
|---|---:|---:|---:|---|
| Speech recognition | $0 API in approved design | $0 API | $0 API | Faster Whisper runs locally; computer energy, setup and model download are real costs. No hosted speech fallback is currently implemented. |
| OCR | $0 API in current implementation | $0 API | $0 API | RapidOCR/ONNX local compute; accuracy and capacity must be measured. |
| Local Qwen | $0 token fee | $0 token fee | $0 token fee if self-hosted | Hardware, electricity, uptime and model management are operational costs. Shared CPU/GPU may become a bottleneck. |
| Local evidence storage | Included in laptop disk | Requires durable disk/backups | Requires object storage/retention policy | Approximate new document data is 0.09 / 0.9 / 9 GB per month; 12-month steady-state is 1.08 / 10.8 / 108 GB before replication/metadata. |
| PostgreSQL | Local dev DB | Not priced | Not priced | Managed-vs-self-hosted, region, availability and backup policy have not been selected. |
| API hosting/background consumer | Local dev server | Not priced | Not priced | Requires the finale/pilot deployment size, TLS/domain and outbox worker decision. |
| Customer links | No separate provider fee | Hosting/egress only | Hosting/egress only | Current link is served by the FastAPI host. It requires a reachable base URL. |

AWS S3 pricing is usage-based and depends on storage class, requests and region; AWS itself recommends its calculator for a real estimate. See [AWS S3 pricing](https://aws.amazon.com/s3/pricing/). The rows above do not assign S3 to the current application because its storage adapter is local filesystem today.

## Cost controls and limits

- Keep rules-first routing; it is the main determinant of LLM spend.
- Keep ASR/OCR local unless language accuracy or device constraints justify a verified hosted alternative.
- Bound source text and output tokens; avoid resending the entire worker history.
- Do not cache one worker's private interpretation for another worker.
- Never optimize cost by silently reducing financial-field review or turning extraction into verification.
- Groq is disabled by default. No real worker data should leave the system unless the cloud-data flag and input policy explicitly allow it.
