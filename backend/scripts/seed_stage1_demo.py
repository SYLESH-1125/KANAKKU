"""Seed three synthetic finale users into the private development database only.

Run with KANAKKU_DEMO_MODE=true. Reset deletes only rows explicitly marked demo_synthetic.
"""

import argparse
from datetime import UTC, date, datetime
from io import BytesIO
from uuid import NAMESPACE_URL, UUID, uuid5

from PIL import Image, ImageDraw
from psycopg.types.json import Jsonb

from app.core.config import get_settings
from app.db.connection import open_pool
from app.schemas.account import NOTICE_VERSION
from app.schemas.stage1 import (
    AllocationInput,
    CaptureEnvelope,
    ExpenseCaptureCreate,
    IncomeStreamCreate,
    MovementCaptureCreate,
    PaymentInput,
    PlatformSettlement,
    WorkCaptureCreate,
    WorkLineInput,
)
from app.services import stage1, stage1_confirmations


def stable(label: str) -> UUID:
    return uuid5(NAMESPACE_URL, f"kanakku-stage1-demo:{label}")


def capture(
    connection,
    worker: UUID,
    stream: UUID,
    label: str,
    description: str,
    agreed: int,
    payments: list[tuple[int, str]],
    *,
    customer: str | None = None,
    quantity: float | None = None,
    unit: str | None = None,
    unit_rate_paise: int | None = None,
    content: str | None = None,
    platform_settlement: PlatformSettlement | None = None,
):
    now = datetime.now(UTC)
    line_id = stable(f"{label}:line")
    payment_inputs = [
        PaymentInput(
            id=stable(f"{label}:payment:{index}"),
            amount_paise=amount,
            payment_method=method,
            claim_kind="RECEIPT",
            financial_class="WORK_INCOME",
            reported_status="REPORTED_RECEIVED",
            paid_at=now,
        )
        for index, (amount, method) in enumerate(payments)
    ]
    work_id = stable(f"{label}:work")
    body = WorkCaptureCreate(
        envelope=CaptureEnvelope(
            client_request_id=stable(f"{label}:capture"),
            source_type="MANUAL",
            captured_at=now,
            language="en",
            content_text=content or f"Synthetic demo record: {description}",
        ),
        income_stream_id=stream,
        work_event_id=work_id,
        counterparty={"display_name": customer} if customer else None,
        work_date=date.today(),
        platform_settlement=platform_settlement,
        completion_status="UNKNOWN",
        line_items=[WorkLineInput(
            id=line_id,
            service_label=description,
            quantity=quantity,
            unit=unit,
            unit_rate_paise=unit_rate_paise,
            agreed_amount_paise=agreed,
            field_origin="EXPLICIT",
        )],
        payments=payment_inputs,
        allocations=[
            AllocationInput(
                id=stable(f"{label}:allocation:{index}"),
                payment_claim_id=payment.id,
                work_line_item_id=line_id,
                allocated_paise=payment.amount_paise,
            )
            for index, payment in enumerate(payment_inputs)
        ],
    )
    return stage1.create_work_capture(connection, worker, body)


def add_expense(connection, worker: UUID, stream: UUID, label: str, amount: int, category: str, description: str):
    now = datetime.now(UTC)
    return stage1.create_expense(
        connection,
        worker,
        ExpenseCaptureCreate(
            envelope=CaptureEnvelope(client_request_id=stable(f"{label}:capture"), source_type="MANUAL", captured_at=now, language="en", content_text=description),
            income_stream_id=stream,
            amount_paise=amount,
            category=category,
            description=description,
            payment_method="CASH",
        ),
    )


def add_movement(connection, worker: UUID, label: str, amount: int, category: str, direction: str, description: str):
    return stage1.create_movement(
        connection,
        worker,
        MovementCaptureCreate(
            envelope=CaptureEnvelope(client_request_id=stable(f"{label}:capture"), source_type="MANUAL", captured_at=datetime.now(UTC), language="en", content_text=description),
            direction=direction,
            amount_paise=amount,
            category=category,
            description=description,
        ),
    )


def repair_arun_platform_gross(connection) -> str:
    """Correct only the known synthetic Arun fixture and retain the prior work snapshot."""
    worker_row = connection.execute(
        "select id from workers where phone=%s and demo_synthetic=true",
        ("+919000000002",),
    ).fetchone()
    if worker_row is None:
        return "No matching synthetic Arun account; no data changed."
    worker = worker_row[0]
    work_id = stable("arun-platform:work")
    with connection.transaction():
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s::text, 0))", (worker,))
        row = connection.execute(
            """select w.version,w.platform_base_earnings_paise,w.platform_incentives_paise,
                      w.platform_gross_earnings_paise,w.platform_deductions_paise,
                      w.platform_net_settlement_paise,l.id,l.agreed_amount_paise,so.content_text,
                      coalesce((select sum(a.allocated_paise) from allocation_claims a
                                join payment_claims p on p.worker_id=a.worker_id and p.id=a.payment_claim_id
                                where a.worker_id=w.worker_id and a.work_event_id=w.id
                                  and p.reported_status='REPORTED_RECEIVED'),0)
               from work_events w join work_line_items l on l.worker_id=w.worker_id and l.work_event_id=w.id
               left join source_observations so on so.worker_id=w.worker_id and so.id=w.source_observation_id
               where w.worker_id=%s and w.id=%s""",
            (worker, work_id),
        ).fetchone()
        if row is None:
            return "Synthetic Arun platform record not found; no data changed."
        version, base, incentives, gross, deductions, net, line_id, old_value, source_text, received = row
        expected_components = (350_000, 80_000, 430_000, 30_000, 400_000)
        target_gross = expected_components[2]
        stored_components = (base, incentives, gross, deductions, net)
        legacy_source_supported = bool(source_text and all(
            phrase in source_text for phrase in ("base ₹3,500", "incentives ₹800", "gross ₹4,300", "deductions ₹300", "net settlement ₹4,000")
        ))
        legacy_untyped_platform = stored_components == (None, None, None, None, None) and legacy_source_supported
        if (received != 400_000 or (stored_components != expected_components and not
                legacy_untyped_platform)):
            raise SystemExit("Synthetic Arun platform record does not match the expected fixture; refusing repair.")
        if old_value == target_gross and stored_components == expected_components:
            return "Synthetic Arun platform work value is already gross; no data changed."
        previous_work_value = 400_000 if legacy_untyped_platform else net
        if old_value != previous_work_value:
            raise SystemExit(f"Synthetic Arun line value {old_value} does not match prior net {previous_work_value}; line={line_id}; source_present={bool(source_text)}; components={stored_components}; refusing repair.")
        before = connection.execute(
            """select jsonb_build_object(
                   'work_event_id',w.id,'work_version',w.version,'work_value_paise',l.agreed_amount_paise,
                   'gross_earnings_paise',w.platform_gross_earnings_paise,
                   'deductions_paise',w.platform_deductions_paise,
                   'net_settlement_paise',w.platform_net_settlement_paise)
               from work_events w join work_line_items l on l.worker_id=w.worker_id and l.work_event_id=w.id
               where w.worker_id=%s and w.id=%s and l.id=%s""",
            (worker, work_id, line_id),
        ).fetchone()[0]
        next_version = version + 1
        connection.execute(
            """insert into claim_revisions(worker_id,id,target_type,target_id,version,snapshot,reason,actor_id)
               values (%s,%s,'WORK_EVENT',%s,%s,%s,%s,%s)
               on conflict(worker_id,target_type,target_id,version) do nothing""",
            (worker, stable("arun-platform:gross-correction-revision"), work_id, next_version,
             Jsonb(before), "Correct seeded platform work value from net settlement to gross; preserve reported net payout.", worker),
        )
        connection.execute(
            "update work_line_items set agreed_amount_paise=%s where worker_id=%s and id=%s",
            (target_gross, worker, line_id),
        )
        connection.execute(
            """update work_events set version=%s,platform_base_earnings_paise=%s,
               platform_incentives_paise=%s,platform_gross_earnings_paise=%s,
               platform_deductions_paise=%s,platform_net_settlement_paise=%s,updated_at=now()
               where worker_id=%s and id=%s""",
            (next_version, 350_000, 80_000, 430_000, 30_000, 400_000, worker, work_id),
        )
        connection.execute(
            """insert into stage2_outbox_events(event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
               values (%s,%s,'financial.claim.corrected',1,'WORK_EVENT',%s,%s)
               on conflict(event_id) do nothing""",
            (stable("arun-platform:gross-correction-event"), worker, work_id,
             Jsonb({"worker_id":str(worker),"work_event_id":str(work_id),"aggregate_version":next_version,
                    "correction":"PLATFORM_GROSS_VALUE","previous_value_paise":old_value,
                    "current_value_paise":target_gross,"deductions_paise":30_000,
                    "reported_net_receipt_paise":net,"revision_id":str(stable("arun-platform:gross-correction-revision"))})),
        )
    return "Corrected synthetic Arun work value to INR 4,300 gross; INR 4,000 reported receipt and INR 300 deductions preserved with revision and Stage 2 event."


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="delete only explicitly tagged synthetic demo workers, then seed again")
    parser.add_argument("--repair-arun-platform-gross", action="store_true", help="version and correct only the known synthetic Arun platform fixture")
    args = parser.parse_args()
    settings = get_settings()
    if not settings.demo_enabled:
        raise SystemExit("Refusing to seed: set KANAKKU_DEMO_MODE=true with the private development database.")

    with open_pool(settings) as pool, pool.connection() as connection:
        # Match the application connection contract: service calls own their transactions.
        connection.autocommit = True
        if args.repair_arun_platform_gross:
            if not settings.demo_enabled:
                raise SystemExit("Refusing repair: enable demo mode with the private development database.")
            print(repair_arun_platform_gross(connection))
            raise SystemExit(0)
        if args.reset:
            with connection.transaction():
                connection.execute("set local kanakku.erasing = 'on'")
                removed = connection.execute(
                    "delete from workers where demo_synthetic = true returning id"
                ).fetchall()
            for (worker_id,) in removed:
                from app.services.files import erase_all

                erase_all(settings.files_dir, worker_id)
            print(f"Removed {len(removed)} synthetic demo workers.")
        existing = connection.execute(
            "select count(*) from workers where demo_synthetic = true"
        ).fetchone()[0]
        if existing:
            raise SystemExit("Synthetic demo users already exist. Run with --reset to reseed only those users.")

        demos = [
            ("Meena", "+919000000001", ["TAILOR", "TUTOR"]),
            ("Arun", "+919000000002", ["DELIVERY"]),
            ("Ramesh", "+919000000003", ["DAIRY"]),
        ]
        workers: dict[str, UUID] = {}
        for name, phone, occupations in demos:
            if connection.execute("select 1 from workers where phone = %s", (phone,)).fetchone():
                raise SystemExit(f"Synthetic demo phone {phone} is already attached to a non-demo account; refusing to alter it.")
            profile = {"name": name, "state": "Tamil Nadu", "district": "Demo District", "place": "Demo Village", "occupations": occupations}
            with connection.transaction():
                (worker,) = connection.execute(
                    "insert into workers(phone,profile,demo_synthetic) values (%s,%s,true) returning id",
                    (phone, Jsonb(profile)),
                ).fetchone()
                connection.execute(
                    "insert into consents(worker_id,purpose,notice_version) values (%s,'KEEP_RECORDS',%s)",
                    (worker, NOTICE_VERSION),
                )
            workers[name] = worker

        with connection.transaction():
            meena = workers["Meena"]
            tailoring = stage1.create_income_stream(connection, meena, IncomeStreamCreate(occupation_code="TAILOR", label="Tailoring"))
            tuition = stage1.create_income_stream(connection, meena, IncomeStreamCreate(occupation_code="TUTOR", label="Home tuition"))
            lakshmi = capture(connection, meena, tailoring.id, "meena-lakshmi", "Blouse stitching", 150_000, [(50_000, "CASH"), (40_000, "UPI")], customer="Lakshmi", quantity=3, unit="blouses")
            stage1_confirmations.create_link(connection, meena, lakshmi.work_event_id, "en")
            image = Image.new("RGB", (640, 360), "white")
            draw = ImageDraw.Draw(image)
            draw.text((32, 42), "KANAKKU DEMO DATA", fill="navy")
            draw.text((32, 100), "NOT A REAL FINANCIAL DOCUMENT", fill="red")
            draw.text((32, 170), "Synthetic supporting evidence sample", fill="black")
            buffer = BytesIO()
            image.save(buffer, format="PNG")
            stage1.attach_evidence(connection, settings.files_dir, meena, buffer.getvalue(), "demo-evidence.png", "WORK_EVENT", lakshmi.work_event_id, 1, "Fictional demo attachment")
            capture(connection, meena, tailoring.id, "meena-priya", "Alteration", 35_000, [(35_000, "CASH")], customer="Priya")
            capture(connection, meena, tailoring.id, "meena-kavitha", "Custom tailoring", 250_000, [(35_000, "CASH"), (215_000, "UPI")], customer="Kavitha")
            capture(connection, meena, tuition.id, "meena-tuition", "Home tuition", 90_000, [(90_000, "UPI")], customer="Tuition family")
            add_expense(connection, meena, tailoring.id, "meena-thread", 30_000, "MATERIALS", "Synthetic thread purchase")
            add_movement(connection, meena, "meena-personal-transfer", 100_000, "PERSONAL_TRANSFER", "IN", "Synthetic personal transfer")
            add_movement(connection, meena, "meena-cash-deposit", 120_000, "CASH_DEPOSIT", "IN", "Synthetic deposit; worker declares this relates to three prior cash receipts")

            arun = workers["Arun"]
            delivery = stage1.create_income_stream(connection, arun, IncomeStreamCreate(occupation_code="DELIVERY", label="Platform delivery"))
            private = stage1.create_income_stream(connection, arun, IncomeStreamCreate(occupation_code="DELIVERY", label="Independent delivery"))
            capture(connection, arun, delivery.id, "arun-platform", "Platform gross earnings", 430_000, [(400_000, "PLATFORM")], content="DEMO DATA — NOT A REAL PLATFORM STATEMENT.", platform_settlement=PlatformSettlement(base_earnings_paise=350_000,incentives_paise=80_000,gross_earnings_paise=430_000,deductions_paise=30_000,net_settlement_paise=400_000))
            capture(connection, arun, private.id, "arun-private", "Private delivery", 70_000, [(45_000, "CASH"), (25_000, "UPI")], customer="Demo customer")
            add_expense(connection, arun, delivery.id, "arun-fuel", 60_000, "FUEL", "Synthetic fuel expense")
            add_expense(connection, arun, delivery.id, "arun-repair", 25_000, "REPAIR", "Synthetic maintenance expense")
            add_movement(connection, arun, "arun-collected", 90_000, "COLLECTED_FOR_OTHER", "IN", "Synthetic merchant collection; not worker income")
            add_movement(connection, arun, "arun-unknown", 20_000, "UNKNOWN", "IN", "Synthetic unclassified credit")
            add_movement(connection, arun, "arun-bank-observation", 400_000, "UNKNOWN", "IN", "Synthetic bank credit describes platform settlement; a duplicate source observation, not another receipt")

            ramesh = workers["Ramesh"]
            dairy = stage1.create_income_stream(connection, ramesh, IncomeStreamCreate(occupation_code="DAIRY", label="Cooperative and direct sales"))
            capture(connection, ramesh, dairy.id, "ramesh-coop", "Cooperative milk supply", 200_000, [(120_000, "BANK")], customer="Demo Village Dairy Cooperative", quantity=50, unit="litres", unit_rate_paise=4_000, content="DEMO DATA — NOT A REAL ORGANIZATION RECORD. 50 litres at ₹40/litre; stated value ₹2,000; reported settlement ₹1,200; claimed balance ₹800.")
            capture(connection, ramesh, dairy.id, "ramesh-direct", "Direct milk sale", 50_000, [(50_000, "CASH")], customer="Demo household", quantity=10, unit="litres", unit_rate_paise=5_000)
            add_expense(connection, ramesh, dairy.id, "ramesh-feed", 40_000, "MATERIALS", "Synthetic cattle feed")

        print("Seeded synthetic accounts (development login OTP is shown by the app):")
        print("Meena  +919000000001  baseline Rs 5,250 work / Rs 4,650 reported / Rs 600 outstanding; acknowledgment pending")
        print("Arun   +919000000002  gross Rs 4,300 / net Rs 4,000 platform + Rs 700 private receipts; expenses Rs 850")
        print("Ramesh +919000000003  Rs 2,500 work / Rs 1,700 reported / Rs 800 outstanding; expense Rs 400")
        print("All statements and identities are fictional demonstration data.")


if __name__ == "__main__":
    main()
