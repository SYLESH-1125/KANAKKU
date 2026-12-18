"""Authenticated, worker-scoped transaction assurance reads."""
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import Db, Worker
from app.core.errors import Problem
from app.services.transaction_assessment import assess_work, work_summaries

router = APIRouter(prefix='/transaction-assessment', tags=['Transaction assurance'])


@router.get('/work-summaries')
def summaries(db: Db, worker: Worker, limit: int = Query(100, ge=1, le=100),
              offset: int = Query(0, ge=0)) -> dict:
    return work_summaries(db, worker, limit, offset)


@router.get('/work/{work_id}')
def work_assessment(work_id: UUID, db: Db, worker: Worker) -> dict:
    result = assess_work(db, worker, work_id)
    if result is None:
        raise Problem(404, 'WORK_NOT_FOUND', 'Work record not found.')
    return result
