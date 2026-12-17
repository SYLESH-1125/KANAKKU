from app.core.config import Settings


def test_stage1_provider_flags_parse_boolean_environment_values(monkeypatch):
    monkeypatch.setenv("KANAKKU_ENABLE_LOCAL_ASR", "false")
    monkeypatch.setenv("KANAKKU_ENABLE_OLLAMA", "0")
    monkeypatch.setenv("KANAKKU_ENABLE_GROQ", "true")
    monkeypatch.setenv("KANAKKU_ENABLE_GEMINI", "no")
    settings = Settings(_env_file=None)
    assert settings.enable_local_asr is False
    assert settings.enable_ollama is False
    assert settings.enable_groq is True
    assert settings.enable_gemini is False


def test_disabled_cloud_provider_needs_no_api_key():
    settings = Settings(_env_file=None, enable_groq=False, enable_gemini=False)
    assert settings.groq_api_key == ""
    assert settings.gemini_api_key == ""
