"""Add one unconfirmed synthetic draft per existing demo worker; never replace a draft."""

from datetime import UTC, datetime
from uuid import NAMESPACE_URL, uuid5

from app.core.config import Settings
from app.db.connection import open_pool
from app.services.sync import lock_worker


def main():
    settings = Settings()
    if not settings.is_development:
        raise RuntimeError("Synthetic drafts are development-only")
    examples = [
        ("Meena", "+919000000001", "Demo — blouse alteration", "Demo customer", 50000, "CASH"),
        ("Arun", "+919000000002", "Demo — delivery payout", "Demo platform", 47000, "BANK"),
        ("Ramesh", "+919000000003", "Demo — milk settlement", "Demo cooperative", 120000, "UPI"),
    ]
    with open_pool(settings) as pool, pool.connection() as db:
        for name, phone, description, customer, amount, method in examples:
            with db.transaction():
                worker = db.execute(
                    "select id from workers where phone=%s and demo_synthetic=true", (phone,)
                ).fetchone()
                if not worker:
                    print(f"{name}: skipped (synthetic worker absent)")
                    continue
                lock_worker(db, worker[0])
                identifier = uuid5(NAMESPACE_URL, f"kanakku:review-demo-draft:v1:{worker[0]}")
                if db.execute(
                    "select 1 from whatsapp_drafts where id=%s or (worker_id=%s and status='OPEN')",
                    (identifier, worker[0]),
                ).fetchone():
                    print(f"{name}: preserved existing draft")
                    continue
                db.execute(
                    """insert into whatsapp_drafts
                    (id,worker_id,status,message_id,received_at,direction,amount_paise,description,
                     payment_method,category,customer_name)
                    values (%s,%s,'OPEN',%s,%s,'IN',%s,%s,%s,'WORK_INCOME',%s)""",
                    (
                        identifier,
                        worker[0],
                        f"synthetic-demo:{identifier}",
                        datetime.now(UTC),
                        amount,
                        description,
                        method,
                        customer,
                    ),
                )
                print(f"{name}: created one unconfirmed synthetic draft")


if __name__ == "__main__":
    main()
