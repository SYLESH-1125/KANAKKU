# Voice capture architecture and verification

## Flow

Expo Audio records a bounded local file → authenticated FastAPI multipart upload → local Faster Whisper singleton in a worker thread → editable transcript → deterministic rules → optional local Ollama Gemma E4B extraction for unresolved meaning → validated candidate → worker edits and confirms → existing Stage 1 transactional write/outbox path.

The mobile fallback is manual capture. Ollama is restricted to loopback on the backend host. Audio is processed from a temporary file that is removed in `finally`; it is not retained as evidence. The transcript/source observation is attached to a voice capture when the claim is committed.

## Implemented in this worktree

- Expo `expo-audio` recorder with permission request, recording timer, stop, playback, cancel, transcription and interpretation progress, editable transcript, draft review and fallback message.
- 20 MB upload limit, 120-second cap, media signature/extension checks, process-level lazy Faster Whisper model and serialized inference off the async event loop.
- Existing Python source parser plus model adapter. Gemma E4B is primary; Qwen 3.5 4B is configured as provider-failure fallback. No automatic multi-model comparison call.
- Separate raw model candidate, validation issues, and sanitized candidate returned for review. Mobile keeps that provenance and requires explicit worker review before save; edits invalidate that review confirmation.
- Payment rows can preserve multiple payments, including repeated methods, rather than compressing to one cash and one UPI amount.

## Runtime status and limits

The user reports Faster Whisper Small multilingual weights are cached locally and reports Ollama `gemma4:e4b` and `qwen3.5:4b` installed. The user supplied a 12-case model benchmark in `VOICE_EVALUATION.md`. This workspace did not load the ASR model, run audio transcription, invoke Ollama inference, or exercise a physical phone during this verification pass. Expo Audio API usage passed TypeScript checks; native recording behavior remains unverified end to end.

Whisper is configured CPU INT8 with four threads and offline model lookup. Actual ASR accuracy/latency must be measured with real recorded English, Tamil and code-switched clips on the target device/backend host. Do not present model-generated fields as verified income.
