from decimal import Decimal

import pytest

from app.services.stage4_opportunities import loan_illustration, match, savings_illustration
from app.services.rbi_household import screen_microfinance


SNAPSHOT = {'occupations': {'TAILOR': {}}, 'overview': {'business_expenses_paise': 120000},
            'stability': {'average_recorded_monthly_paise': 2000000, 'recorded_month_count': 12},
            'readiness': {}, 'missing_information': []}


def test_opportunity_never_assumes_eligibility_from_occupation():
    results = {r['id']: r for r in match(SNAPSHOT)}
    assert results['pm-vishwakarma']['status'] == 'More information required'
    assert 'TAILOR' in results['pm-vishwakarma']['why'][0]
    assert results['apy']['status'] == 'More information required'
    assert {r['id']: r for r in match(SNAPSHOT, {'age': 52})}['apy']['status'] == 'Known requirement not met'


def test_loan_zero_interest_and_missing_debt():
    result = loan_illustration(1200000, Decimal(0), 12, None, SNAPSHOT)
    assert result['monthly_repayment_paise'] == 100000
    assert result['total_repayment_paise'] == 1200000
    assert loan_illustration(100, Decimal(0), 12, 0, SNAPSHOT)['total_interest_paise'] == 0
    assert result['illustrative_residual_cash_flow_paise'] is None
    with pytest.raises(ValueError):
        loan_illustration(0, Decimal(12), 12, 0, SNAPSHOT)


def test_household_ratio_and_residual_are_distinct():
    result = screen_microfinance(annual_income_paise=24000000,
        monthly_existing_repayment_paise=300000, monthly_proposed_repayment_paise=500000,
        monthly_household_expense_paise=1400000)
    assert result['monthly_income_denominator_paise'] == 2000000
    assert Decimal(result['repayment_ratio']) == Decimal('0.4')
    assert result['residual_after_expenses_and_debt_paise'] == -200000


def test_savings_has_no_invented_return():
    result = savings_illustration(1000000, 6, 100000, SNAPSHOT)
    assert result['monthly_contribution_paise'] == 150000
    assert 'No interest or investment return assumed.' in result['assumptions']
