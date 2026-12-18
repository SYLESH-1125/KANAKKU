from datetime import date

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, Db, Worker
from app.core.errors import Problem
from app.services import stage3, stage3_ai
from app.services.stage3_report_context import transaction_documentation, trustgraph_summary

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
    use_ai: bool = False


@router.post('/ask')
async def ask(body: Question, db: Db, worker: Worker, settings: AppSettings) -> dict:
    begin, finish = period(body.start, body.end)
    grounded = stage3.answer(body.question, stage3.snapshot(db, worker, begin, finish))
    return await stage3_ai.explain(body.question, grounded, settings) if body.use_ai else grounded


@router.get('/report')
def report(db: Db, worker: Worker, start: date | None = None, end: date | None = None) -> dict:
    begin, finish = period(start, end)
    data = stage3.snapshot(db, worker, begin, finish)
    data['trustgraph_summary'] = trustgraph_summary(db, worker, begin, finish)
    data['transaction_documentation'] = transaction_documentation(db, worker, begin, finish)
    return {'schema_version': 1, 'snapshot_version': 'stage3-intelligence-v1',
            'report_date': date.today().isoformat(), 'access_scope': 'WORKER_SELF_ONLY',
            'customer_private_information_included': False, 'intelligence': data}


@router.get('/snapshot')
def stage4_snapshot(db: Db, worker: Worker, start: date | None = None, end: date | None = None) -> dict:
    """Versioned read-only Stage 4 bridge; never broadens worker authorization."""
    return report(db, worker, start, end)


def _projection(db: Db, worker: Worker, start: date | None, end: date | None,
                sections: str | None, include_household: bool) -> dict:
    from app.services.stage3_report import build_report
    begin, finish = period(start, end)
    data = stage3.snapshot(db, worker, begin, finish)
    data['trustgraph_summary'] = trustgraph_summary(db, worker, begin, finish)
    if sections is None or 'transaction_documentation' in sections.split(','):
        data['transaction_documentation'] = transaction_documentation(db, worker, begin, finish)
    profile, demo_synthetic = db.execute(
        'select profile,demo_synthetic from workers where id=%s', (worker,)).fetchone()
    try:
        return build_report(data, sections=sections.split(',') if sections else None,
                            worker_profile=profile or {}, include_household=include_household,
                            demo_synthetic=demo_synthetic)
    except ValueError as error:
        raise Problem(422, 'INVALID_SECTION', str(error)) from error


@router.get('/report/preview')
def report_preview(db: Db, worker: Worker, start: date | None = None, end: date | None = None,
                   sections: str | None = None, include_household: bool = False) -> dict:
    return _projection(db, worker, start, end, sections, include_household)


@router.get('/report/pdf')
def report_pdf(db: Db, worker: Worker, start: date | None = None, end: date | None = None,
               sections: str | None = None, include_household: bool = False) -> Response:
    from app.services.stage3_report import render_pdf
    projection = _projection(db, worker, start, end, sections, include_household)
    return Response(render_pdf(projection), media_type='application/pdf', headers={
        'Content-Disposition': 'attachment; filename="kanakku-income-report.pdf"',
        'Cache-Control': 'no-store',
    })
