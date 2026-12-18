"""Seed an isolated, idempotent transaction-documentation demo worker.

Only the private integration database and phone +919000000005 are eligible. No
baseline worker is changed, reset or deleted. Every financial row is synthetic.
"""
from datetime import UTC, date, datetime, timedelta
from uuid import NAMESPACE_URL, UUID, uuid5

from psycopg.types.json import Jsonb

from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool
from app.schemas.account import NOTICE_VERSION
from app.schemas.confirmation import ConfirmationResponseCreate
from app.schemas.stage1 import (
    AllocationInput,
    CaptureEnvelope,
    CounterpartyInput,
    IncomeStreamCreate,
    PaymentInput,
    PlatformSettlement,
    WorkCaptureCreate,
    WorkLineInput,
    WorkPaymentCreate,
)
from app.services import stage1, stage1_confirmations, stage1_imports, stage2
from scripts.seed_stage1_demo import _receipt_image

PHONE = '+919000000005'
CASES = (
    ('supported_upi', 'TAILOR', 40_000, 40_000, 'UPI', 'A UPI receipt and work record'),
    ('unsupported_cash', 'TAILOR', 25_000, 25_000, 'CASH', 'Cash reported without independent evidence'),
    ('receipt_mismatch', 'TAILOR', 60_000, 20_000, 'UPI', 'Receipt amount differs from work balance'),
    ('duplicate_receipt', 'TAILOR', 40_000, 40_000, 'UPI', 'A repeated receipt image'),
    ('reused_reference', 'TAILOR', 30_000, 30_000, 'UPI', 'A reused payment reference'),
    ('recurring_tuition', 'TUTOR', 50_000, 50_000, 'BANK', 'Recurring tuition fee'),
    ('dependent_confirmation', 'TAILOR', 45_000, 45_000, 'CASH', 'Customer confirmation on worker device'),
    ('bank_receipt_match', 'TAILOR', 70_000, 70_000, 'UPI', 'Bank and receipt observations'),
    ('dairy_mismatch', 'DAIRY', 80_000, 50_000, 'BANK', 'Quantity and rate require review'),
    ('platform_deduction', 'DELIVERY', 100_000, 90_000, 'PLATFORM', 'Gross and net platform settlement'),
    ('partial_settlement', 'TAILOR', 90_000, 40_000, 'UPI', 'Partial payment and later settlement'),
    ('corrected_contradiction', 'TAILOR', 35_000, 35_000, 'CASH', 'Correction and reassessment example'),
)


def stable(label: str) -> UUID:
    return uuid5(NAMESPACE_URL, f'kanakku-analysis-demo:{label}')


def allowed(settings) -> bool:
    target = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    files = (BACKEND_DIR / 'var' / 'integration-demo-files').resolve()
    return (settings.demo_enabled and settings.local_database_dir.resolve() == target
            and settings.files_dir.resolve() == files)


def _capture(db, worker: UUID, stream: UUID, item: tuple, *, when: date | None = None,
             customer_id: UUID | None = None) -> UUID:
    key, _occupation, value, paid, method, description = item
    work_id, line_id, payment_id = (stable(f'{key}:{part}') for part in ('work', 'line', 'payment'))
    now = datetime.now(UTC)
    effective_day = when or date.today()
    effective_time = datetime.combine(effective_day, now.timetz())
    payment = PaymentInput(id=payment_id, amount_paise=paid, payment_method=method,
                           financial_class='WORK_INCOME', reported_status='REPORTED_RECEIVED',
                           paid_at=effective_time, reference='REUSED-DEMO-REF' if key in
                           {'supported_upi', 'reused_reference'} else f'ANALYSIS-{key.upper()}')
    platform = (PlatformSettlement(base_earnings_paise=100_000, incentives_paise=0,
                                  gross_earnings_paise=100_000, deductions_paise=10_000,
                                  net_settlement_paise=90_000) if key == 'platform_deduction' else None)
    quantity = 20 if key == 'dairy_mismatch' else None
    rate = 5_000 if key == 'dairy_mismatch' else None
    body = WorkCaptureCreate(
        envelope=CaptureEnvelope(client_request_id=stable(f'{key}:capture'), source_type='MANUAL',
                                 captured_at=effective_time, language='en',
                                 content_text=f'SYNTHETIC ANALYSIS DEMO: {description}'),
        income_stream_id=stream, work_event_id=work_id, work_date=effective_day,
        counterparty=(CounterpartyInput(id=customer_id) if customer_id else
                      CounterpartyInput(display_name='Synthetic tuition family')
                      if key == 'recurring_tuition' else None),
        completion_status='COMPLETED', platform_settlement=platform,
        line_items=[WorkLineInput(id=line_id, service_label=description, quantity=quantity,
                                  unit='litres' if quantity else None,
                                  unit_rate_paise=rate, agreed_amount_paise=value,
                                  field_origin='EXPLICIT')],
        payments=[payment], allocations=[AllocationInput(id=stable(f'{key}:allocation'),
                                                   payment_claim_id=payment_id,
                                                   work_line_item_id=line_id,
                                                   allocated_paise=paid)],
    )
    stage1.create_work_capture(db, worker, body)
    return work_id


def _correct_synthetic_work(db, worker: UUID) -> bool:
    """Version a single known synthetic agreement; retain the earlier declaration."""
    work_id = stable('corrected_contradiction:work')
    line_id = stable('corrected_contradiction:line')
    with db.transaction():
        row = db.execute(
            'select w.version,l.agreed_amount_paise from work_events w join work_line_items l '
            'on l.worker_id=w.worker_id and l.work_event_id=w.id '
            'where w.worker_id=%s and w.id=%s and l.id=%s for update of w',
            (worker, work_id, line_id),
        ).fetchone()
        if not row:
            raise SystemExit('Synthetic correction target is missing.')
        version, old_value = row
        if old_value == 40_000 and version >= 2:
            return False
        if old_value != 35_000 or version != 1:
            raise SystemExit('Synthetic correction target changed unexpectedly; refusing revision.')
        db.execute(
            "insert into claim_revisions(worker_id,id,target_type,target_id,version,snapshot,reason,actor_id) "
            "values (%s,%s,'WORK_EVENT',%s,%s,%s,%s,%s) "
            'on conflict(worker_id,target_type,target_id,version) do nothing',
            (worker, stable('corrected_contradiction:revision'), work_id, 2,
             Jsonb({'work_event_id': str(work_id), 'work_version': version,
                    'work_value_paise': old_value, 'reported_received_paise': 35_000}),
             'Synthetic correction: agreement was 400 INR, not 350 INR.', worker),
        )
        db.execute('update work_line_items set agreed_amount_paise=40000 '
                   'where worker_id=%s and id=%s', (worker, line_id))
        db.execute('update work_events set version=2,updated_at=now() '
                   'where worker_id=%s and id=%s', (worker, work_id))
    with db.transaction():
        stage2._reconcile_aggregate(db, worker, 'WORK_EVENT', work_id)
    return True


def _deliver_synthetic_dispute(db, worker: UUID) -> None:
    """Apply only this worker's pending dispute before versioning its work claim."""
    work_id = stable('corrected_contradiction:work')
    with db.transaction():
        row = db.execute(
            "select event_id,payload,status from stage2_outbox_events "
            "where worker_id=%s and event_type='counterparty.responded' "
            "and aggregate_id=%s order by created_at limit 1 for update",
            (worker, work_id),
        ).fetchone()
        if not row:
            raise SystemExit('Synthetic dispute response event is missing.')
        event_id, payload, status = row
        if status == 'DELIVERED':
            return
        if status not in {'PENDING', 'FAILED'}:
            raise SystemExit('Synthetic dispute is processing elsewhere; retry after it finishes.')
        stage2._process_response(db, {'worker_id': worker, 'payload': payload})
        stage2._reconcile_aggregate(db, worker, 'WORK_EVENT', work_id)
        db.execute(
            "update stage2_outbox_events set status='DELIVERED',delivered_at=now(), "
            'completed_schema_version=1 where event_id=%s', (event_id,))


def seed(db, files_root) -> dict:
    existing = db.execute('select id,demo_synthetic from workers where phone=%s', (PHONE,)).fetchone()
    if existing and not existing[1]:
        raise SystemExit('Analysis demo phone belongs to a real account; refusing to seed.')
    if existing:
        worker = existing[0]
    else:
        with db.transaction():
            worker = db.execute(
                'insert into workers(phone,profile,demo_synthetic) values (%s,%s,true) returning id',
                (PHONE, Jsonb({'name': 'Analysis Demo', 'state': 'Tamil Nadu',
                               'district': 'Synthetic District',
                               'occupations': ['TAILOR', 'TUTOR', 'DAIRY', 'DELIVERY']})),
            ).fetchone()[0]
            db.execute("insert into consents(worker_id,purpose,notice_version) values (%s,'KEEP_RECORDS',%s)",
                       (worker, NOTICE_VERSION))
    streams = {}
    for code in ('TAILOR', 'TUTOR', 'DAIRY', 'DELIVERY'):
        row = db.execute('select id from income_streams where worker_id=%s and occupation_code=%s '
                         'order by created_at limit 1', (worker, code)).fetchone()
        streams[code] = row[0] if row else stage1.create_income_stream(
            db, worker, IncomeStreamCreate(occupation_code=code, label=f'Synthetic {code.title()}')).id
    created = 0
    for item in CASES:
        key, occupation, *_ = item
        work_id = stable(f'{key}:work')
        if db.execute('select 1 from work_events where worker_id=%s and id=%s',
                      (worker, work_id)).fetchone():
            continue
        _capture(db, worker, streams[occupation], item)
        created += 1
    prior_key = 'recurring_tuition_prior'
    if not db.execute('select 1 from work_events where worker_id=%s and id=%s',
                      (worker, stable(f'{prior_key}:work'))).fetchone():
        tuition_customer = db.execute('select counterparty_id from work_events '
                                      'where worker_id=%s and id=%s',
                                      (worker, stable('recurring_tuition:work'))).fetchone()[0]
        _capture(db, worker, streams['TUTOR'],
                 (prior_key, 'TUTOR', 50_000, 50_000, 'BANK', 'Prior recurring tuition fee'),
                 when=date.today() - timedelta(days=35), customer_id=tuition_customer)
        created += 1
    # Attach only synthetic, explicitly labelled evidence. Fingerprints and references
    # are deliberately reused in two cases to exercise duplicate handling.
    for key, amount, reference in (
        ('supported_upi', 400, 'ANALYSIS-SUPPORTED-UPI'),
        ('duplicate_receipt', 400, 'ANALYSIS-SUPPORTED-UPI'),
        ('receipt_mismatch', 600, 'ANALYSIS-RECEIPT-MISMATCH'),
        ('bank_receipt_match', 700, 'ANALYSIS-BANK-RECEIPT-MATCH'),
    ):
        payment_id = stable(f'{key}:payment')
        exists = db.execute("select 1 from evidence_links where worker_id=%s and target_type='PAYMENT_CLAIM' "
                            'and target_id=%s', (worker, payment_id)).fetchone()
        if not exists:
            stage1.attach_evidence(db, files_root, worker, _receipt_image(amount, reference),
                                   f'analysis-{key}.png', 'PAYMENT_CLAIM', payment_id, 1,
                                   'SYNTHETIC DEMO RECEIPT - NOT REAL')
    link = db.execute("select 1 from confirmation_requests where worker_id=%s and target_type='WORK_EVENT' "
                      'and target_id=%s', (worker, stable('dependent_confirmation:work'))).fetchone()
    if not link:
        _, token = stage1_confirmations.create_link(
            db, worker, stable('dependent_confirmation:work'), 'en')
        stage1_confirmations.answer(db, token, ConfirmationResponseCreate(
            response='CONFIRMED', note='Synthetic dependent customer assertion; not independent payment proof.'))
    contradiction = stable('corrected_contradiction:work')
    if not db.execute("select 1 from confirmation_requests where worker_id=%s and target_type='WORK_EVENT' "
                      'and target_id=%s', (worker, contradiction)).fetchone():
        _, token = stage1_confirmations.create_link(db, worker, contradiction, 'en')
        stage1_confirmations.answer(db, token, ConfirmationResponseCreate(
            response='DISPUTED', note='Synthetic correction example: agreement should be 400 INR.'))
    _deliver_synthetic_dispute(db, worker)
    corrected = _correct_synthetic_work(db, worker)
    csv = (b'date,description,amount,direction,reference\n'
           b'2026-12-18,Synthetic matched bank observation,700.00,CREDIT,ANALYSIS-BANK-RECEIPT-MATCH\n')
    stage1_imports.import_csv(db, worker, stable('bank-observation-import'),
                              'SYNTHETIC BANK OBSERVATION', 'analysis-bank.csv', csv)
    partial = stable('partial_settlement:work')
    if not db.execute('select 1 from payment_claims where worker_id=%s and id=%s',
                      (worker, stable('partial_settlement:later'))).fetchone():
        now = datetime.now(UTC)
        stage1.add_payment_to_work(db, worker, partial, WorkPaymentCreate(
            envelope=CaptureEnvelope(client_request_id=stable('partial_settlement:later:capture'),
                                     source_type='MANUAL', captured_at=now, language='en',
                                     content_text='SYNTHETIC DEMO: later partial settlement'),
            payment=PaymentInput(id=stable('partial_settlement:later'), amount_paise=20_000,
                                 payment_method='BANK', paid_at=now, reported_status='REPORTED_RECEIVED'),
            allocated_paise=20_000))
    return {'worker_id': str(worker), 'created_work': created,
            'scenario_count': len(CASES), 'corrected': corrected}


def main() -> None:
    settings = get_settings()
    if not allowed(settings):
        raise SystemExit('Refusing to seed outside the private integration demo database.')
    with open_pool(settings) as pool, pool.connection() as db:
        db.autocommit = True
        result = seed(db, settings.files_dir)
    print(f"Analysis Demo {PHONE}: {result['scenario_count']} scenarios; "
          f"{result['created_work']} new work records. Synthetic data only.")


if __name__ == '__main__':
    main()
