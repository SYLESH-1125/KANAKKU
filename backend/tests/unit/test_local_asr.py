import asyncio
from pathlib import Path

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

    def fail(path, _settings):
        observed.append(path)
        raise Problem(503, "ASR_UNAVAILABLE", "Unavailable")

    monkeypatch.setattr(local_asr, "_transcribe_file", fail)
    with pytest.raises(Problem):
        asyncio.run(local_asr.transcribe_audio(b"RIFFxxxxWAVE", "clip.wav", settings))
    assert len(observed) == 1
    assert not observed[0].exists()
