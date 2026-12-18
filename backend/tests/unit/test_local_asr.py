import asyncio
import builtins
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.core.config import Settings
from app.core.errors import Problem
from app.services import local_asr


def test_audio_signature_accepts_common_containers():
    assert local_asr._has_audio_signature(b"RIFFxxxxWAVE")
    assert local_asr._has_audio_signature(b"\x00\x00\x00\x18ftypM4A ")
    assert local_asr._has_audio_signature(b"OggS")
    assert not local_asr._has_audio_signature(b"<svg onload=alert(1)>")


def test_bad_audio_is_rejected_before_inference(tmp_path: Path):
    settings = Settings(_env_file=None, files_dir=tmp_path)
    with pytest.raises(Problem):
        asyncio.run(local_asr.transcribe_audio(b"not audio", "clip.m4a", settings))
    assert list(tmp_path.iterdir()) == []
    assert local_asr._MODEL is None


def test_temporary_audio_is_removed_after_inference_failure(tmp_path: Path, monkeypatch):
    settings = Settings(_env_file=None, files_dir=tmp_path)
    observed: list[Path] = []

    def fail(path, _settings, _request_id, _speaking, _app_language):
        observed.append(path)
        raise Problem(503, "ASR_UNAVAILABLE", "Unavailable")

    monkeypatch.setattr(local_asr, "_transcribe_file", fail)
    with pytest.raises(Problem):
        asyncio.run(local_asr.transcribe_audio(b"RIFFxxxxWAVE", "clip.wav", settings))
    assert len(observed) == 1
    assert not observed[0].exists()


def test_unreadable_asr_package_returns_manual_fallback(monkeypatch):
    original_import = builtins.__import__

    def unreadable_package(name, *args, **kwargs):
        if name == "faster_whisper":
            raise PermissionError("package is not readable")
        return original_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", unreadable_package)
    monkeypatch.setattr(local_asr, "_MODEL", None)
    with pytest.raises(Problem) as result:
        local_asr._model(Settings(_env_file=None))
    assert result.value.status == 503
    assert result.value.code == "ASR_NOT_INSTALLED"


@pytest.mark.parametrize("speaking,effective", [("en", "en"), ("ta", "ta"), ("mixed", "ta"), ("hi", "hi"), ("auto", None)])
def test_explicit_speaking_mode_controls_whisper_without_translation(monkeypatch, speaking, effective):
    from faster_whisper import audio as whisper_audio

    calls = []

    class Model:
        def transcribe(self, _audio, **kwargs):
            calls.append(kwargs)
            return [SimpleNamespace(text="A recorded statement")], SimpleNamespace(language=effective, duration=2.0)

    monkeypatch.setattr(whisper_audio, "decode_audio", lambda *_args, **_kwargs: [0] * 32000)
    monkeypatch.setattr(local_asr, "_model", lambda *_args: Model())
    result = local_asr._transcribe_file(Path("synthetic.wav"), Settings(_env_file=None, enable_local_asr=True),
                                        "test", speaking, "en")
    assert calls[0]["language"] == effective
    assert calls[0]["task"] == "transcribe"
    assert result["effectiveLanguage"] == effective
    assert result["languageReviewRequired"] is False


def test_unrelated_script_requires_review_before_financial_interpretation():
    assert local_asr._language_review_required("लक्ष्मी काम पांच हजार", "en") is True
    assert local_asr._language_review_required("லக்ஷ்மி வேலை", "en") is True
    assert local_asr._language_review_required("Lakshmi blouse stitching", "en") is False
