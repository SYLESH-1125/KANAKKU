"""Worker passport, scoped reviewer access and educational planning APIs."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Request, Response
from fastapi.responses import HTMLResponse
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, Db, Worker
from app.api.stage3 import period
from app.core.errors import Problem
from app.services import stage3, stage4_clarification, stage4_consent, stage4_opportunities
from app.services.stage3_report import DEFAULT_SECTIONS, render_pdf

router = APIRouter(prefix='/stage4', tags=['Stage 4 access'])
NO_STORE = {'Cache-Control': 'no-store, private, max-age=0', 'Pragma': 'no-cache',
            'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}


def chosen(value: str | None) -> list[str]:
    return value.split(',') if value else list(DEFAULT_SECTIONS)


@router.get('/passport/preview')
def passport_preview(db: Db, worker: Worker, start: date | None = None, end: date | None = None,
                     sections: str | None = None) -> dict:
    begin, finish = period(start, end)
    return stage4_consent.preview(db, worker, chosen(sections), begin, finish)


class GrantBody(BaseModel):
    recipient: str = Field(min_length=1, max_length=200)
    purpose: str = Field(min_length=1, max_length=500)
    sections: list[str] = Field(min_length=1)
    start: date
    end: date
    expires_in_hours: int = Field(ge=1, le=168)
    consent: bool


@router.post('/grants')
def create_grant(body: GrantBody, request: Request, db: Db, worker: Worker, settings: AppSettings) -> dict:
    if not body.consent:
        raise Problem(422, 'CONSENT_REQUIRED', 'Explicit sharing consent is required.')
    result = stage4_consent.create_grant(db, worker, body.recipient, body.purpose,
                                         body.sections, body.start, body.end, body.expires_in_hours)
    # Opaque bearer access is a demo flow; possession does not verify institutional identity.
    from urllib.parse import urlsplit
    generated = str(request.url_for('reviewer_page', token=result['token']))
    result['url'] = (settings.reviewer_base_url.rstrip('/') + urlsplit(generated).path
                     if settings.reviewer_base_url else generated)
    result['access_model'] = 'Bearer link. Recipient identity is not independently verified.'
    return result


@router.get('/grants')
def list_grants(db: Db, worker: Worker) -> list[dict]:
    grants = stage4_consent.list_grants(db, worker)
    for grant in grants:
        grant['start'] = grant['period']['start']
        grant['end'] = grant['period']['end']
        grant['access_count'] = sum(event['action'] in ('VIEW', 'PDF') for event in grant['access_events'])
    return grants


@router.post('/grants/{grant_id}/revoke')
def revoke_grant(grant_id: UUID, db: Db, worker: Worker) -> dict:
    return stage4_consent.revoke_grant(db, worker, grant_id)


@router.get('/review/{token}', name='reviewer_page')
def reviewer_page(token: str, db: Db) -> HTMLResponse:
    from app.sharing.reviewer_page import render_reviewer_page
    stage4_consent.read_grant(db, token)
    return HTMLResponse(render_reviewer_page(token), headers=NO_STORE)


@router.get('/review/{token}/data')
def reviewer_data(token: str, db: Db) -> Response:
    grant = stage4_consent.read_grant(db, token)
    from fastapi.responses import JSONResponse
    return JSONResponse({k: v for k, v in grant.items() if k != 'worker_id'}, headers=NO_STORE)


@router.get('/review/{token}/pdf')
def reviewer_pdf(token: str, db: Db) -> Response:
    grant = stage4_consent.read_grant(db, token, action='PDF')
    return Response(render_pdf(grant['snapshot']), media_type='application/pdf', headers={
        **NO_STORE, 'Content-Disposition': 'attachment; filename="kanakku-shared-passport.pdf"'})


class QuestionBody(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


@router.post('/review/{token}/clarifications')
def request_clarification(token: str, body: QuestionBody, db: Db) -> dict:
    grant = stage4_consent.read_grant(db, token, action='CLARIFICATION')
    return stage4_clarification.request_clarification(db, UUID(grant['grant_id']), body.question)


@router.get('/review/{token}/clarifications')
def reviewer_clarifications(token: str, db: Db) -> list[dict]:
    grant = stage4_consent.read_grant(db, token)
    return stage4_clarification.list_for_grant(db, UUID(grant['grant_id']))


@router.get('/clarifications')
def worker_clarifications(db: Db, worker: Worker) -> list[dict]:
    items = stage4_clarification.list_for_worker(db, worker)
    for item in items:
        item['declined_at'] = item['responded_at'] if item['status'] == 'DECLINED' else None
    return items


class AnswerBody(BaseModel):
    response: str = ''
    decline: bool = False


@router.post('/clarifications/{clarification_id}/respond')
def respond_clarification(clarification_id: UUID, body: AnswerBody, db: Db, worker: Worker) -> dict:
    return stage4_clarification.answer_clarification(db, worker, clarification_id,
                                                      body.response, body.decline)


@router.get('/opportunities')
def opportunities(db: Db, worker: Worker, start: date | None = None,
                  end: date | None = None, age: int | None = None,
                  state: str | None = None) -> list[dict]:
    begin, finish = period(start, end)
    answers = {k: v for k, v in {'age': age, 'state': state}.items() if v is not None}
    return stage4_opportunities.match(stage3.snapshot(db, worker, begin, finish), answers)


class LoanBody(BaseModel):
    amount_paise: int
    annual_rate_percent: Decimal
    months: int
    existing_monthly_obligations_paise: int | None = None
    start: date | None = None
    end: date | None = None


@router.post('/loan/illustration')
def loan(body: LoanBody, db: Db, worker: Worker) -> dict:
    begin, finish = period(body.start, body.end)
    try:
        return stage4_opportunities.loan_illustration(body.amount_paise, body.annual_rate_percent,
             body.months, body.existing_monthly_obligations_paise, stage3.snapshot(db, worker, begin, finish))
    except ValueError as error:
        raise Problem(422, 'INVALID_ILLUSTRATION', str(error)) from error


class SavingsBody(BaseModel):
    target_paise: int
    months: int
    already_saved_paise: int = 0
    start: date | None = None
    end: date | None = None


@router.post('/savings/illustration')
def savings(body: SavingsBody, db: Db, worker: Worker) -> dict:
    begin, finish = period(body.start, body.end)
    try:
        return stage4_opportunities.savings_illustration(body.target_paise, body.months,
             body.already_saved_paise, stage3.snapshot(db, worker, begin, finish))
    except ValueError as error:
        raise Problem(422, 'INVALID_ILLUSTRATION', str(error)) from error


class ProgressBody(BaseModel):
    saved: bool = False
    documents_ready: list[str] = []
    passport_prepared: bool = False
    official_route_opened: bool = False
    worker_reported_submission: bool = False
    worker_reported_follow_up: bool = False


@router.get('/preparations')
def preparations(db: Db, worker: Worker) -> list[dict]:
    rows = db.execute('select opportunity_id,progress,updated_at from stage4_preparations where worker_id=%s', (worker,)).fetchall()
    return [{'opportunity_id': r[0], **r[1], 'updated_at': r[2].isoformat(),
             'status_source': 'WORKER_REPORTED'} for r in rows]


@router.put('/preparations/{opportunity_id}')
def save_preparation(opportunity_id: str, body: ProgressBody, db: Db, worker: Worker) -> dict:
    if opportunity_id not in {x['id'] for x in stage4_opportunities.CATALOG}:
        raise Problem(404, 'OPPORTUNITY_NOT_FOUND', 'Opportunity was not found.')
    progress = body.model_dump()
    row = db.execute('''insert into stage4_preparations(worker_id,opportunity_id,progress)
        values (%s,%s,%s) on conflict (worker_id,opportunity_id) do update
        set progress=excluded.progress,updated_at=now() returning updated_at''',
        (worker, opportunity_id, Jsonb(progress))).fetchone()
    return {'opportunity_id': opportunity_id, **progress, 'updated_at': row[0].isoformat(),
            'status_source': 'WORKER_REPORTED'}
