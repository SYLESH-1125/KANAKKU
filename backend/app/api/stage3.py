from datetime import date, timedelta

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import Db, Worker
from app.core.errors import Problem
from app.services import stage3

router = APIRouter(prefix='/stage3', tags=['Stage 3 intelligence'])


def period(start: date | None, end: date | None) -> tuple[date, date]:
    finish = end or date.today()
    begin = start or finish.replace(day=1)
    if begin > finish or (finish - begin).days > 1096:
        raise Problem(422, 'INVALID_PERIOD', 'Choose a period of at most three years with start before end.')
    return begin, finish


@router.get('/intelligence')
def intelligence(db: Db, worker: Worker, start: date | None = None, end: date | None = None) -> dict:
    begin, finish = period(start, end)
    return stage3.snapshot(db, worker, begin, finish)


class Question(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    start: date | None = None
    end: date | None = None


@router.post('/ask')
def ask(body: Question, db: Db, worker: Worker) -> dict:
    begin, finish = period(body.start, body.end)
    return stage3.answer(body.question, stage3.snapshot(db, worker, begin, finish))


@router.get('/report')
def report(db: Db, worker: Worker, start: date | None = None, end: date | None = None) -> dict:
    begin, finish = period(start, end)
    data = stage3.snapshot(db, worker, begin, finish)
    return {'schema_version': 1, 'snapshot_version': 'stage3-intelligence-v1',
            'report_date': date.today().isoformat(), 'access_scope': 'WORKER_SELF_ONLY',
            'customer_private_information_included': False, 'intelligence': data}
