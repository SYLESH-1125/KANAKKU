from fastapi import APIRouter, Request

from app.db.connection import is_database_up
from app.schemas.health import Health

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
def read_health(request: Request) -> Health:
    return Health(database="ok" if is_database_up(request.app.state.pool) else "unavailable")
