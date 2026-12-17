# Voice capture architecture and status

## Intended flow

Expo audio recording → bounded multipart upload → FastAPI validation → reusable Faster Whisper model in a worker thread → original transcript → deterministic financial parser → optional local Qwen → worker review → normal Stage 1 commit.

The approved first ASR configuration is multilingual Faster Whisper `large-v3-turbo`, CPU INT8 when CUDA support is not already suitable. Evaluate a smaller multilingual model if RAM, latency or financial-field accuracy is poor. A 6 GB RTX 4050 does not imply 6 GB system RAM; measured free system RAM was about 3.8 GB at initial inspection.

## Implemented

- Bounded `/api/v1/stage1/voice/transcribe` route with file-size/format checks.
- Lazy, process-level Faster Whisper singleton, serialized inference and safe manual fallback.
- No forced English transcription; original transcript is returned for correction.
- Rules-first transcript interpretation endpoint.

## Blocked / not verified

- `expo-audio` could not be installed because npm access was denied in the execution sandbox. No record/stop/playback UI exists yet.
- `faster-whisper==1.2.1` and `rapidfuzz==3.14.7` package fetch was denied. Model weights have not been downloaded.
- No Tamil, English, mixed-language audio benchmark has been run.
- Ollama and Qwen are not installed; no model latency/quality claims are made.

## Manual unlock steps

From `mobile`, run `npx expo install expo-audio` in a network-enabled terminal. From `backend`, install the pinned dependencies using the workspace Python. Install Ollama from its official Windows distribution and pull `qwen3.5:4b`. Recheck available RAM/disk first. Then run the evaluation cases in `VOICE_EVALUATION.md`; do not enable local voice in the judge demo until the actual recording/transcription path has been exercised on the target device.
