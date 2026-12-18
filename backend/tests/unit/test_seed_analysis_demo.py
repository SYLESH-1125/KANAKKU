from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.config import BACKEND_DIR
from scripts import seed_analysis_demo
from scripts.seed_analysis_demo import CASES, PHONE, allowed, stable


def test_analysis_demo_is_separate_and_has_twelve_stable_cases():
    assert PHONE == '+919000000005'
    assert len(CASES) == 12
    assert len({case[0] for case in CASES}) == 12
    assert len({stable(case[0] + ':work') for case in CASES}) == 12


def test_guard_requires_demo_mode_and_exact_private_database():
    expected = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    files = (BACKEND_DIR / 'var' / 'integration-demo-files').resolve()
    def settings(demo, db, evidence=files):
        return SimpleNamespace(demo_enabled=demo, local_database_dir=db, files_dir=evidence)
    assert allowed(settings(True, expected))
    assert not allowed(settings(False, expected))
    assert not allowed(settings(True, Path('C:/other-db')))
    assert not allowed(settings(True, expected, Path('C:/wrong-files')))


@pytest.mark.parametrize('case', CASES)
def test_each_scenario_is_valid_stage1_capture(monkeypatch, case):
    seen = []
    monkeypatch.setattr(seed_analysis_demo.stage1, 'create_work_capture',
                        lambda _db, _worker, body: seen.append(body))
    worker, stream = uuid4(), uuid4()
    result = seed_analysis_demo._capture(None, worker, stream, case)
    assert result == stable(case[0] + ':work')
    assert seen[0].income_stream_id == stream
    assert seen[0].payments[0].financial_class == 'WORK_INCOME'
