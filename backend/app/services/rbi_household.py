"""Minimal household declarations and transparent microfinance-policy screening.

This is informational capture and a calculator, not lender underwriting or approval.
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from psycopg import Connection
from psycopg.types.json import Jsonb

RBI_POLICY_VERSION = "RBI-CREDIT-FACILITIES-2025-2026-10-01"
HOUSEHOLD_LIMIT_PAISE = 30_000_000  # INR 300,000


def screen_microfinance(
    *, annual_income_paise: int | None, monthly_existing_repayment_paise: int | None,
    monthly_proposed_repayment_paise: int, future_financed_activity_income_paise: int = 0,
    monthly_household_expense_paise: int | None = None, stricter_repayment_ratio: Decimal | None = None,
    secured: bool = False, lender_category: str = "UNSPECIFIED",
) -> dict[str, Any]:
    if monthly_proposed_repayment_paise < 0 or future_financed_activity_income_paise < 0:
        raise ValueError("Amounts must not be negative")
    if stricter_repayment_ratio is not None and not Decimal(0) <= stricter_repayment_ratio <= Decimal("0.5"):
        raise ValueError("A lender policy ratio must be between 0 and 0.5")
    eligible_income = annual_income_paise is not None and annual_income_paise <= HOUSEHOLD_LIMIT_PAISE
    denominator = annual_income_paise // 12 if annual_income_paise is not None else None
    known_debts = monthly_existing_repayment_paise is not None
    total = (monthly_existing_repayment_paise + monthly_proposed_repayment_paise) if known_debts else None
    ratio = (Decimal(total) / Decimal(denominator)) if total is not None and denominator and denominator > 0 else None
    ceiling = stricter_repayment_ratio if stricter_repayment_ratio is not None else Decimal("0.5")
    ratio_result = "UNKNOWN" if not known_debts or denominator is None else (
        "UNKNOWN_INCOME" if denominator == 0 else ("WITHIN_LIMIT" if ratio <= ceiling else "ABOVE_LIMIT")
    )
    annual_status = "UNKNOWN" if annual_income_paise is None else ("UP_TO_THRESHOLD" if eligible_income else "ABOVE_THRESHOLD")
    residual = None
    if denominator is not None and total is not None and monthly_household_expense_paise is not None:
        residual = denominator - total - monthly_household_expense_paise
    return {
        "policy_version": RBI_POLICY_VERSION,
        "lender_category": lender_category,
        "annual_household_income_status": annual_status,
        "annual_income_paise": annual_income_paise,
        "annual_microfinance_threshold_paise": HOUSEHOLD_LIMIT_PAISE,
        "collateral_free_microfinance_definition_applies": eligible_income and not secured if annual_income_paise is not None else None,
        "monthly_income_denominator_paise": denominator,
        "future_financed_activity_income_excluded_paise": future_financed_activity_income_paise,
        "monthly_existing_repayment_paise": monthly_existing_repayment_paise,
        "monthly_proposed_repayment_paise": monthly_proposed_repayment_paise,
        "monthly_combined_repayment_paise": total,
        "repayment_ratio": str(ratio) if ratio is not None else None,
        "repayment_limit_ratio": str(ceiling),
        "repayment_policy_result": ratio_result,
        "monthly_household_expense_paise": monthly_household_expense_paise,
        "residual_after_expenses_and_debt_paise": residual,
        "expenses_used_in_regulatory_ratio": False,
        "decision": "INFORMATIONAL_SCREEN_ONLY_NOT_LOAN_APPROVAL",
        "limitations": ["Unknown income or debt is not treated as zero.", "Future income from the financed activity is excluded.",
                        "Household expenses are contextual validation and are not deducted from the regulatory ratio denominator.",
                        "A regulated lender must apply its current approved policy and determine scope/applicability."],
    }


def persist_household(connection: Connection, worker: UUID, body: dict[str, Any]) -> dict[str, Any]:
    """Persist a scoped self-declared household profile and return its separately computed screen."""
    household_id = body.get("household_id") or uuid4()
    profile_version = body.get("profile_version", 1)
    members = body.get("members", [])
    if not members or len(members) > 20:
        raise ValueError("A household requires 1 to 20 scoped members")
    for member in members:
        if member.get("linked_worker_id") and member.get("consent_status") != "CONSENTED":
            raise ValueError("A linked household member needs explicit consent")
    referenced: list[UUID] = []
    for member in members:
        for income in member.get("income_sources", []):
            for raw_id in income.get("source_claim_ids", []):
                try:
                    referenced.append(UUID(str(raw_id)))
                except (TypeError, ValueError) as error:
                    raise ValueError("A household source claim ID must be a UUID") from error
    unique_refs = list(dict.fromkeys(referenced))
    observed = []
    if unique_refs:
        # Cross-worker financial sources are deliberately unavailable until a real
        # member authorization flow exists. A consent flag in this request is not one.
        observed = connection.execute(
            """select p.id,p.amount_paise,p.reported_status,p.financial_class,p.paid_at,i.id,i.status
               from payment_claims p
               left join stage2_payment_claim_links l on l.worker_id=p.worker_id and l.payment_claim_id=p.id
               left join stage2_payment_identities i on i.worker_id=l.worker_id and i.id=l.payment_identity_id
               where p.worker_id=%s and p.id=any(%s)""",
            (worker, unique_refs),
        ).fetchall()
        if len(observed) != len(unique_refs):
            raise ValueError("A household source claim is unavailable to this worker")
    annual = body.get("annual_income_paise")
    # Source-level income aggregation excludes internal remittances and future financed-activity claims.
    if annual is None:
        declared = [income for member in members for income in member.get("income_sources", [])]
        if any(item.get("known_status") == "UNKNOWN" for item in declared):
            annual = None
        else:
            groups: set[str] = set()
            annual = 0
            for item in declared:
                if item.get("future_financed_activity") or item.get("category") == "INTERNAL_TRANSFER":
                    continue
                group = item.get("internal_transfer_group")
                if group and group in groups:
                    continue
                if group:
                    groups.add(group)
                monthly = item.get("historical_monthly_amount_paise")
                months = item.get("active_months")
                if monthly is None or months is None:
                    annual = None
                    break
                annual += int(monthly) * int(months)
    existing = body.get("monthly_existing_repayment_paise")
    debts = body.get("debts", [])
    if existing is None:
        if not debts or any(
            d.get("status") != "KNOWN"
            or d.get("monthly_principal_paise") is None
            or d.get("monthly_interest_paise") is None
            for d in debts
        ):
            existing = None
        else:
            existing = sum(d["monthly_principal_paise"] + d["monthly_interest_paise"] for d in debts)
    expenses = body.get("monthly_expense_paise")
    result = screen_microfinance(
        annual_income_paise=annual, monthly_existing_repayment_paise=existing,
        monthly_proposed_repayment_paise=int(body.get("monthly_proposed_repayment_paise", 0)),
        future_financed_activity_income_paise=int(body.get("future_financed_activity_income_paise", 0)),
        monthly_household_expense_paise=expenses, secured=bool(body.get("secured", False)),
        lender_category=str(body.get("lender_category", "UNSPECIFIED")),
    )
    received = [row for row in observed if row[2] == "REPORTED_RECEIVED" and row[3] in {"WORK_INCOME", "OTHER_INCOME", "REIMBURSEMENT"}]
    result["observed_financial_context"] = {
        "unique_source_claim_count": len(unique_refs),
        "reported_receipts_paise": sum(int(row[1]) for row in received),
        "repeated_source_claim_ids": [str(item) for item in dict.fromkeys(referenced) if referenced.count(item) > 1],
        "reconciled_identity_count": len({str(row[5]) for row in received if row[6] == "ESTABLISHED"}),
        "coverage_start": min((row[4].isoformat() for row in received if row[4] is not None), default=None),
        "coverage_end": max((row[4].isoformat() for row in received if row[4] is not None), default=None),
        "annual_income_treatment": "DECLARED_HISTORICAL_ESTIMATES_NOT_ADDED_TO_LINKED_RECEIPTS",
        "limitations": ["Linked records are this worker's reported payment claims, not verified household annual income.",
                        "A short observation period is not extrapolated into twelve months.",
                        "Other household members' records require a separate authorization flow."],
    }
    with connection.transaction():
        connection.execute(
            """insert into household_profiles(worker_id,id,profile_version,consent_status,assessment_period_start,assessment_period_end,attributes)
               values (%s,%s,%s,%s,%s,%s,%s)""",
            (worker,household_id,profile_version,body.get("consent_status","SELF_ONLY"),body.get("period_start"),body.get("period_end"),
             Jsonb({"accommodation":body.get("accommodation"),"amenities":body.get("amenities",[]),"assets":body.get("assets",[]),"policy_result":result})),
        )
        member_ids=[]
        for member in members:
            member_id=member.get("id") or uuid4();member_ids.append(member_id)
            connection.execute(
                """insert into household_members(worker_id,household_id,id,linked_worker_id,relationship,earning_status,consent_status,attributes)
                   values (%s,%s,%s,%s,%s,%s,%s,%s)""",
                (worker,household_id,member_id,member.get("linked_worker_id"),member.get("relationship","SELF"),member.get("earning_status","UNKNOWN"),
                 member.get("consent_status","SELF"),Jsonb({"occupation":member.get("occupation"),"sector":member.get("sector"),"employment_nature":member.get("employment_nature")})),
            )
            for income in member.get("income_sources",[]):
                connection.execute(
                    """insert into household_income_declarations(worker_id,household_id,member_id,id,category,occupation,sector,employment_nature,frequency,active_months,active_days,historical_monthly_amount_paise,known_status,internal_transfer_group,future_financed_activity,source_claim_ids)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                    (worker,household_id,member_id,income.get("id") or uuid4(),income.get("category","OTHER"),income.get("occupation"),income.get("sector"),income.get("employment_nature"),income.get("frequency"),income.get("active_months"),income.get("active_days"),income.get("historical_monthly_amount_paise"),income.get("known_status","UNKNOWN"),income.get("internal_transfer_group"),income.get("future_financed_activity",False),Jsonb(income.get("source_claim_ids",[]))),
                )
        for debt in debts:
            connection.execute(
                """insert into household_debt_declarations(worker_id,household_id,id,status,monthly_principal_paise,monthly_interest_paise,secured,source_reference)
                   values (%s,%s,%s,%s,%s,%s,%s,%s)""",
                (worker,household_id,debt.get("id") or uuid4(),debt.get("status","UNKNOWN"),debt.get("monthly_principal_paise"),debt.get("monthly_interest_paise"),debt.get("secured"),debt.get("source_reference")),
            )
        for expense in body.get("expenses",[]):
            connection.execute(
                "insert into household_expense_declarations(worker_id,household_id,id,category,regular_monthly_paise,irregular_annual_paise) values (%s,%s,%s,%s,%s,%s)",
                (worker,household_id,expense.get("id") or uuid4(),expense.get("category","OTHER"),expense.get("regular_monthly_paise"),expense.get("irregular_annual_paise")),
            )
    result["household_id"] = str(household_id)
    result["member_ids"] = [str(i) for i in member_ids]
    result["household_scope"] = "RBI_DEFINITION_APPLIES_TO_LENDER_POLICY; APP_CAPTURE_SCOPE_REQUIRES_WORKER_CONSENT"
    return result
