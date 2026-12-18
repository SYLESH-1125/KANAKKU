import secrets
from functools import cached_property, lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_prefix="KANAKKU_", extra="ignore"
    )

    # Empty means: run a private PostgreSQL inside this folder, for development only.
    database_url: str = ""
    local_database_dir: Path = BACKEND_DIR / "var" / "postgres"
    files_dir: Path = BACKEND_DIR / "var" / "files"
    # Protects login codes. Required with a real database.
    secret: str = ""

    # Bounded Stage 1 AI providers. Flags are parsed as booleans by pydantic-settings; disabled
    # providers never need credentials and are never contacted at application startup.
    enable_rules: bool = True
    enable_local_asr: bool = True
    asr_provider: str = "faster_whisper"
    asr_model: str = "small"
    asr_device: str = "cpu"
    asr_compute_type: str = "int8"
    asr_cpu_threads: int = Field(default=4, ge=1, le=8)
    asr_local_files_only: bool = True
    asr_cache_dir: Path = BACKEND_DIR.parent / ".tools" / "huggingface" / "hub"
    enable_ollama: bool = True
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "gemma4:e4b"
    ollama_fallback_model: str = "qwen3.5:4b"
    ollama_max_output_tokens: int = Field(default=512, ge=128, le=1024)
    ollama_keep_alive: str = "5m"
    interpreter_preference: str = "LOCAL_FIRST"
    enable_groq: bool = False
    groq_model: str = "openai/gpt-oss-20b"
    groq_api_key: str = Field(
        "", validation_alias=AliasChoices("groq_api_key", "KANAKKU_GROQ_API_KEY", "GROQ_API_KEY")
    )
    enable_gemini: bool = False
    gemini_api_key: str = Field(
        "", validation_alias=AliasChoices("gemini_api_key", "KANAKKU_GEMINI_API_KEY", "GEMINI_API_KEY")
    )
    enable_cloud_for_real_data: bool = False
    ai_timeout_seconds: int = Field(default=60, ge=1, le=180)
    demo_mode: bool = False
    enable_stage2_worker: bool = True
    # Comma-separated web origins. Production has no cross-origin access unless explicitly set.
    cors_origins: str = ""
    reviewer_base_url: str = ""  # Development LAN origin for a second-device passport QR.

    @property
    def browser_origins(self) -> list[str]:
        configured = [item.strip().rstrip("/") for item in self.cors_origins.split(",") if item.strip()]
        if not self.is_development:
            return configured
        local = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (8081, 8082)]
        return list(dict.fromkeys([*local, *configured]))

    # WhatsApp Business Platform (Meta Cloud API). All empty means WhatsApp is switched off.
    # Each also answers to the name Meta's own guides use, e.g. WHATSAPP_ACCESS_TOKEN.
    # Credentials alone never turn this provider on.
    enable_whatsapp: bool = False
    whatsapp_token: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_token", "KANAKKU_WHATSAPP_TOKEN", "WHATSAPP_ACCESS_TOKEN"
        ),
    )
    whatsapp_phone_number_id: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_phone_number_id",
            "KANAKKU_WHATSAPP_PHONE_NUMBER_ID",
            "WHATSAPP_PHONE_NUMBER_ID",
        ),
    )
    whatsapp_app_secret: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_app_secret",
            "KANAKKU_WHATSAPP_APP_SECRET",
            "META_APP_SECRET",
            "WHATSAPP_APP_SECRET",
        ),
    )
    whatsapp_verify_token: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_verify_token", "KANAKKU_WHATSAPP_VERIFY_TOKEN", "WHATSAPP_VERIFY_TOKEN"
        ),
    )
    # Account IDs and test-recipient metadata help operators reconcile Meta dashboard setup;
    # they are not used as authorization or as a message destination by the webhook adapter.
    whatsapp_business_account_id: str = ""
    whatsapp_app_id: str = ""
    whatsapp_test_sender: str = ""
    whatsapp_test_recipient: str = ""
    # The number workers message, shown in the app. Not a secret. Digits only, e.g. 9198...
    whatsapp_number: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_number", "KANAKKU_WHATSAPP_NUMBER", "WHATSAPP_NUMBER"
        ),
    )
    whatsapp_api: str = "https://graph.facebook.com/v25.0"
    # Supabase Auth phone sign-in sends and checks login codes when both are set. The key is the
    # project's public "anon" or "publishable" key, never the service key.
    supabase_url: str = Field(
        "", validation_alias=AliasChoices("supabase_url", "KANAKKU_SUPABASE_URL", "SUPABASE_URL")
    )
    supabase_key: str = Field(
        "",
        validation_alias=AliasChoices(
            "supabase_key",
            "KANAKKU_SUPABASE_KEY",
            "SUPABASE_ANON_KEY",
            "SUPABASE_PUBLISHABLE_KEY",
        ),
    )
    # Login codes go out as this approved Meta "authentication" template. Empty: none are sent.
    whatsapp_login_template: str = Field(
        "",
        validation_alias=AliasChoices(
            "whatsapp_login_template",
            "KANAKKU_WHATSAPP_LOGIN_TEMPLATE",
            "WHATSAPP_LOGIN_TEMPLATE",
        ),
    )
    whatsapp_login_language: str = Field(
        "en",
        validation_alias=AliasChoices(
            "whatsapp_login_language",
            "KANAKKU_WHATSAPP_LOGIN_LANGUAGE",
            "WHATSAPP_LOGIN_LANGUAGE",
        ),
    )

    @property
    def whatsapp_ready(self) -> bool:
        return self.enable_whatsapp and all(
            (
                self.whatsapp_token,
                self.whatsapp_phone_number_id,
                self.whatsapp_app_secret,
                self.whatsapp_verify_token,
            )
        )

    @property
    def demo_enabled(self) -> bool:
        return self.demo_mode and self.is_development

    @property
    def supabase_phone_ready(self) -> bool:
        return self.supabase_url.startswith("https://") and bool(self.supabase_key)

    @property
    def whatsapp_login_ready(self) -> bool:
        return self.whatsapp_ready and bool(self.whatsapp_login_template)

    @property
    def is_development(self) -> bool:
        return not self.database_url

    @cached_property
    def secret_key(self) -> bytes:
        if self.secret:
            return self.secret.encode()
        if not self.is_development:
            raise RuntimeError("KANAKKU_SECRET is not set")
        # Login codes live for minutes, so in development a new key at each start is fine.
        return secrets.token_bytes(32)


@lru_cache
def get_settings() -> Settings:
    return Settings()
