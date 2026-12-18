import os
import shutil
import tempfile
from pathlib import Path

# Set before the app is imported: tests never touch the development database or its files.
BACKEND = Path(__file__).resolve().parents[1]
os.environ["KANAKKU_DATABASE_URL"] = ""
os.environ["KANAKKU_LOCAL_DATABASE_DIR"] = str(BACKEND / "var" / "test-postgres")
os.environ["KANAKKU_FILES_DIR"] = tempfile.mkdtemp(prefix="kanakku-files-")
os.environ["KANAKKU_ENABLE_STAGE2_WORKER"] = "false"  # Tests drive the durable consumer explicitly.
os.environ["KANAKKU_DIGILOCKER_MOCK_ENABLED"] = "true"
os.environ["KANAKKU_DIGILOCKER_MODE"] = "mock"
os.environ["KANAKKU_DEMO_MODE"] = "true"
os.environ["KANAKKU_SECRET"] = "test-only-digilocker-fingerprint-key"
# Made-up WhatsApp settings: tests never reach Meta, and these replace any in .env.
os.environ["KANAKKU_ENABLE_WHATSAPP"] = "true"
os.environ["KANAKKU_WHATSAPP_TOKEN"] = "test-token"
os.environ["KANAKKU_WHATSAPP_PHONE_NUMBER_ID"] = "1000"
os.environ["KANAKKU_WHATSAPP_APP_SECRET"] = "test-app-secret"
os.environ["KANAKKU_WHATSAPP_VERIFY_TOKEN"] = "test-verify"
os.environ["KANAKKU_WHATSAPP_NUMBER"] = "919000000000"

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture(scope="session", autouse=True)
def _remove_files():
    yield
    shutil.rmtree(os.environ["KANAKKU_FILES_DIR"], ignore_errors=True)


@pytest.fixture(scope="session")
def _server():
    with TestClient(create_app()) as client:
        yield client


@pytest.fixture
def client(_server):
    """One server for all tests, with an empty database for each."""
    with _server.app.state.pool.connection() as db:
        db.execute("truncate workers, login_codes, whatsapp_messages cascade")
    return _server


@pytest.fixture
def db(client):
    with client.app.state.pool.connection() as connection:
        connection.autocommit = True
        yield connection
        connection.autocommit = False


AGREED = {"agreedToNotice": "2026-12-14", "isAdult": True}


@pytest.fixture
def log_in(client, db):
    """Signs in a phone number and returns the headers for that worker."""

    def log_in(phone="+919876543210"):
        db.execute("delete from login_codes")
        sent = client.post("/api/v1/auth/code", json={"phone": phone}).json()
        reply = client.post(
            "/api/v1/auth/verify",
            json={"challengeId": sent["challengeId"], "code": sent["testCode"], **AGREED},
        )
        return {"Authorization": f"Bearer {reply.json()['token']}"}

    return log_in
