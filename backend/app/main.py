import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    account,
    health,
    links,
    receipts,
    stage1,
    stage2,
    stage3,
    stage4,
    sync,
    transaction_assessment,
    whatsapp,
    whatsapp_drafts,
)
from app.core.config import get_settings
from app.core.errors import add_error_handlers
from app.core.logs import hide_links_in_access_log
from app.db.connection import open_pool
from app.db.migrate import migrate
from app.ingestion.documents.receipt_file import load_reader
from app.services.stage2 import run_worker as run_stage2_worker
from app.services.supabase_phone import SupabasePhone
from app.services.whatsapp_client import WhatsAppClient


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    _ = settings.secret_key  # A real server without its secret must not start.
    with open_pool(settings) as pool:
        if settings.is_development:
            with pool.connection() as connection:
                migrate(connection)
        app.state.pool = pool
        app.state.settings = settings
        app.state.whatsapp = WhatsAppClient(settings)
        app.state.supabase = SupabasePhone(settings)
        threading.Thread(target=load_reader, daemon=True).start()
        app.state.stage2_stop = threading.Event()
        app.state.whatsapp_stop = threading.Event()
        whatsapp_thread = None
        if settings.whatsapp_ready:
            whatsapp_thread = threading.Thread(
                target=whatsapp.recover_inbound, args=(app, app.state.whatsapp_stop),
                name="kanakku-whatsapp-inbound", daemon=True,
            )
            whatsapp_thread.start()
        stage2_thread = None
        if settings.enable_stage2_worker:
            stage2_thread = threading.Thread(
                target=run_stage2_worker, args=(pool, settings.files_dir, app.state.stage2_stop),
                name="kanakku-stage2-outbox", daemon=True,
            )
            stage2_thread.start()
        try:
            yield
        finally:
            app.state.stage2_stop.set()
            app.state.whatsapp_stop.set()
            if whatsapp_thread:
                whatsapp_thread.join(timeout=3)
            if stage2_thread:
                stage2_thread.join(timeout=3)


def create_app() -> FastAPI:
    app = FastAPI(title="KANAKKU", version="0.1.0", lifespan=lifespan, max_body_size=1_000_000)
    add_error_handlers(app)
    app.add_middleware(CORSMiddleware, allow_origins=get_settings().browser_origins,
                       allow_credentials=False, allow_methods=["GET", "POST", "PUT", "DELETE"],
                       allow_headers=["Authorization", "Content-Type", "X-Voice-Request-ID",
                                      "X-Speaking-Language", "X-App-Language"])
    hide_links_in_access_log()
    api = APIRouter(prefix="/api/v1")
    api.include_router(health.router)
    api.include_router(receipts.router)
    api.include_router(account.router)
    api.include_router(sync.router)
    api.include_router(links.router)
    api.include_router(whatsapp.router)
    api.include_router(whatsapp_drafts.router)
    api.include_router(stage1.router)
    api.include_router(stage2.router)
    api.include_router(stage3.router)
    api.include_router(stage4.router)
    api.include_router(transaction_assessment.router)
    app.include_router(api)
    app.include_router(links.pages)
    return app


app = create_app()
