from decimal import Decimal

from app.services.rbi_household import HOUSEHOLD_LIMIT_PAISE, screen_microfinance


def test_household_microfinance_threshold_is_inclusive_and_next_paise_is_above():
    at_limit = screen_microfinance(
        annual_income_paise=HOUSEHOLD_LIMIT_PAISE,
        monthly_existing_repayment_paise=0,
        monthly_proposed_repayment_paise=0,
    )
    above = screen_microfinance(
        annual_income_paise=HOUSEHOLD_LIMIT_PAISE + 1,
        monthly_existing_repayment_paise=0,
        monthly_proposed_repayment_paise=0,
    )
    assert at_limit["annual_household_income_status"] == "UP_TO_THRESHOLD"
    assert at_limit["collateral_free_microfinance_definition_applies"] is True
    assert above["annual_household_income_status"] == "ABOVE_THRESHOLD"
    assert above["collateral_free_microfinance_definition_applies"] is False


def test_repayment_ratio_boundary_and_stricter_lender_policy():
    exactly = screen_microfinance(
        annual_income_paise=24_000_000,
        monthly_existing_repayment_paise=300_000,
        monthly_proposed_repayment_paise=700_000,
    )
    above = screen_microfinance(
        annual_income_paise=24_000_000,
        monthly_existing_repayment_paise=300_000,
        monthly_proposed_repayment_paise=700_001,
    )
    stricter = screen_microfinance(
        annual_income_paise=24_000_000,
        monthly_existing_repayment_paise=300_000,
        monthly_proposed_repayment_paise=500_000,
        stricter_repayment_ratio=Decimal("0.35"),
    )
    assert exactly["repayment_ratio"] == "0.5"
    assert exactly["repayment_policy_result"] == "WITHIN_LIMIT"
    assert above["repayment_policy_result"] == "ABOVE_LIMIT"
    assert stricter["repayment_policy_result"] == "ABOVE_LIMIT"


def test_unknown_income_or_debt_stays_unknown_and_future_income_is_excluded():
    result = screen_microfinance(
        annual_income_paise=None,
        monthly_existing_repayment_paise=None,
        monthly_proposed_repayment_paise=250_000,
        future_financed_activity_income_paise=10_000_000,
        monthly_household_expense_paise=100_000,
    )
    assert result["annual_household_income_status"] == "UNKNOWN"
    assert result["repayment_policy_result"] == "UNKNOWN"
    assert result["monthly_income_denominator_paise"] is None
    assert result["future_financed_activity_income_excluded_paise"] == 10_000_000
    assert result["residual_after_expenses_and_debt_paise"] is None


def test_expenses_are_separate_from_regulatory_ratio_but_used_for_residual():
    result = screen_microfinance(
        annual_income_paise=24_000_000,
        monthly_existing_repayment_paise=300_000,
        monthly_proposed_repayment_paise=500_000,
        monthly_household_expense_paise=1_400_000,
    )
    assert result["repayment_ratio"] == "0.4"
    assert result["expenses_used_in_regulatory_ratio"] is False
    assert result["residual_after_expenses_and_debt_paise"] == -200_000
