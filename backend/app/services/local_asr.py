"""Lazy, single-instance local Whisper transcription with bounded audio inputs."""

import asyncio
import logging
import os
import tempfile
import threading
import time
import unicodedata
from pathlib import Path
from uuid import uuid4

from app.core.config import Settings
from app.core.errors import Problem

MAX_AUDIO_BYTES = 20_000_000
MAX_AUDIO_SECONDS = 120
ALLOWED_EXTENSIONS = {".wav", ".mp3", ".m4a", ".mp4", ".webm", ".ogg", ".flac", ".aac"}
_MODEL = None
_MODEL_KEY: tuple[str, str, str] | None = None
_MODEL_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Semaphore(1)
_log = logging.getLogger("uvicorn.error")
SPEAKING_LANGUAGES = {"en": "en", "ta": "ta", "mixed": "ta", "hi": "hi", "auto": None}


def _language_review_required(transcript: str, speaking_language: str) -> bool:
    letters = [char for char in transcript if unicodedata.category(char).startswith("L")]
    if not letters:
        return True
    devanagari = sum("\u0900" <= char <= "\u097f" for char in letters)
    tamil = sum("\u0b80" <= char <= "\u0bff" for char in letters)
    if speaking_language not in {"hi", "auto"} and devanagari >= 3 and devanagari / len(letters) > 0.2:
        return True
    return speaking_language == "en" and tamil >= 3 and tamil / len(letters) > 0.2


def _has_audio_signature(data: bytes) -> bool:
    return data.startswith(
        (b"RIFF", b"ID3", b"OggS", b"fLaC", b"\x1aE\xdf\xa3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2")
    ) or data[4:8] == b"ftyp"


def _model(settings: Settings, request_id: str | None = None):
    global _MODEL, _MODEL_KEY
    key = (settings.asr_model, settings.asr_device, settings.asr_compute_type)
    with _MODEL_LOCK:
        if _MODEL is None or _MODEL_KEY != key:
            started = time.perf_counter()
            if settings.is_development:
                _log.info("[ASR][%s] model_initialization_started", request_id or "local")
            try:
                from faster_whisper import WhisperModel
                from faster_whisper.utils import download_model
            except (ImportError, PermissionError, OSError):
                raise Problem(503, "ASR_NOT_INSTALLED", "Local speech recognition is unavailable. Enter the details manually.") from None
            try:
                # Resolve names from the pre-populated HF cache only. Never trigger a model
                # download at first use or send audio to an external transcription service.
                model_path = download_model(
                    settings.asr_model,
                    local_files_only=settings.asr_local_files_only,
                    cache_dir=str(settings.asr_cache_dir),
                )
                _MODEL = WhisperModel(
                    model_path,
                    device=settings.asr_device,
                    compute_type=settings.asr_compute_type,
                    cpu_threads=max(1, min(settings.asr_cpu_threads, os.cpu_count() or 1)),
                )
            except FileNotFoundError:
                raise Problem(503, "ASR_MODEL_NOT_CACHED", "The selected speech model is not available offline; enter the details manually.") from None
            except Exception:  # noqa: BLE001 - inference runtimes expose backend-specific failures
                raise Problem(503, "ASR_UNAVAILABLE", "Local speech recognition is unavailable; enter the details manually.") from None
            _MODEL_KEY = key
            if settings.is_development:
                _log.info("[ASR][%s] model_ready cached=true cold=true duration_ms=%d", request_id or "local", round((time.perf_counter() - started) * 1000))
        elif settings.is_development:
            _log.info("[ASR][%s] model_ready cached=true cold=false", request_id or "local")
        return _MODEL


def _transcribe_file(path: Path, settings: Settings, request_id: str | None = None,
                     speaking_language: str = "auto", app_language: str = "en") -> dict:
    if not settings.enable_local_asr:
        raise Problem(503, "ASR_DISABLED", "Local speech recognition is turned off.")
    if settings.asr_provider != "faster_whisper":
        raise Problem(503, "ASR_PROVIDER_UNSUPPORTED", "The configured speech provider is unavailable.")
    with _INFERENCE_LOCK:
        try:
            from faster_whisper.audio import decode_audio

            decode_started = time.perf_counter()
            audio = decode_audio(str(path), sampling_rate=16000)
            if settings.is_development:
                _log.info("[AUDIO][%s] decode_completed duration_ms=%d", request_id or "local", round((time.perf_counter() - decode_started) * 1000))
            if len(audio) / 16000 > MAX_AUDIO_SECONDS:
                raise Problem(413, "AUDIO_TOO_LONG", "Record an audio clip of two minutes or less.")
            model = _model(settings, request_id)
            inference_started = time.perf_counter()
            effective_language = SPEAKING_LANGUAGES[speaking_language]
            if settings.is_development:
                _log.info("[ASR][%s] transcription_started app_locale=%s speaking=%s effective=%s task=transcribe",
                          request_id or "local", app_language, speaking_language, effective_language or "auto")
            segments, info = model.transcribe(
                audio,
                task="transcribe",
                language=effective_language,
                beam_size=5,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 1000},
                without_timestamps=True,
            )
            if info.duration > MAX_AUDIO_SECONDS:
                raise Problem(413, "AUDIO_TOO_LONG", "Record an audio clip of two minutes or less.")
            transcript = " ".join(segment.text.strip() for segment in segments).strip()
            language_review_required = _language_review_required(transcript, speaking_language)
            if settings.is_development:
                _log.info("[ASR][%s] transcription_completed duration_ms=%d reported_language=%s detection_performed=%s probability=%s language_review=%s",
                          request_id or "local", round((time.perf_counter() - inference_started) * 1000),
                          info.language if info.language else "unknown", speaking_language == "auto",
                          round(float(info.language_probability), 2) if speaking_language == "auto" and getattr(info, "language_probability", None) is not None else "not_applicable",
                          language_review_required)
        except Problem:
            raise
        except Exception:  # noqa: BLE001 - decoder and model errors need a manual-entry fallback
            raise Problem(503, "ASR_UNAVAILABLE", "Speech recognition failed; enter the details manually.") from None
        if not transcript:
            raise Problem(422, "NO_SPEECH", "No clear speech was recognized. Try again or enter the details manually.")
        return {
            "transcript": transcript[:12000],
            "language": info.language if info.language in {"ta", "hi", "en"} else None,
            "speakingLanguage": speaking_language,
            "effectiveLanguage": effective_language,
            "languageReviewRequired": language_review_required,
            "durationSeconds": min(round(float(info.duration), 1), MAX_AUDIO_SECONDS),
            "provider": "faster_whisper",
            "model": settings.asr_model,
            "requiresWorkerReview": True,
        }


async def transcribe_audio(data: bytes, filename: str, settings: Settings, request_id: str | None = None,
                           speaking_language: str = "auto", app_language: str = "en") -> dict:
    if speaking_language not in SPEAKING_LANGUAGES or app_language not in {"en", "ta", "hi"}:
        raise Problem(422, "VOICE_LANGUAGE_INVALID", "Choose a supported speaking language.")
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS or not _has_audio_signature(data):
        raise Problem(422, "INVALID_AUDIO", "Upload a supported audio recording.")
    if not data or len(data) > MAX_AUDIO_BYTES:
        raise Problem(413, "AUDIO_TOO_LARGE", "Audio must be smaller than 20 MB.")
    settings.files_dir.mkdir(parents=True, exist_ok=True)
    path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            prefix="kanakku-audio-", suffix=suffix, dir=settings.files_dir, delete=False
        ) as handle:
            path = Path(handle.name)
            handle.write(data)
        assert path is not None
        return await asyncio.to_thread(_transcribe_file, path, settings, request_id or str(uuid4()),
                                       speaking_language, app_language)
    finally:
        if path is not None:
            path.unlink(missing_ok=True)
