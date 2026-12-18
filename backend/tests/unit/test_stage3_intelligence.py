from datetime import date

from app.services.stage3 import analyze, answer
from scripts.stage3_synthetic_history import fixture


def test_payment_date_and_missing_months_are_not_double_counted():
    rows = [
        {'id': 'a', 'kind': 'WORK', 'status': 'COMPLETED', 'occupation': 'TAILORING',
         'activity_date': '2026-01-20', 'work_value_paise': 10000,
         'received_paise': 10000, 'pending_paise': 0},
        {'id': 'b', 'kind': 'EXPENSE', 'activity_date': '2026-02-06',
         'category': 'BUSINESS_EXPENSE', 'amount_paise': 2000},
    ]
    profile = {'schema_version': 2, 'worker_id': 'worker',
               'established_canonical_receipts_paise': 10000, 'limitations': []}
    payments = {'a': [{'id': 'p', 'status': 'REPORTED_RECEIVED', 'paid_at': '2026-02-05',
                       'allocated_paise': 10000, 'method': 'UPI'}]}
    data = analyze(rows, profile, date(2026, 2, 1), date(2026, 2, 28), payments)
    assert data['overview']['work_value_paise'] == 0
    assert data['overview']['received_paise'] == 10000
    assert data['overview']['net_business_cash_flow_paise'] == 8000
    assert data['months'][0]['month'] == '2026-02'
    assert data['stability']['coefficient_of_variation'] is None
    assert '₹100.00' in answer('How much did I earn?', data)['answer']


def test_longitudinal_seasonality_and_occupation_metrics():
    rows = fixture()['history']
    data = analyze(rows, {'schema_version': 2, 'worker_id': 'synthetic'},
                   date(2025, 1, 1), date(2026, 12, 31))
    assert data['seasonality']['supported']
    assert any(o['month'] == 10 and o['direction'] == 'higher'
               for o in data['seasonality']['observations'])
    assert data['seasonality']['coverage'] == {'2025': 11, '2026': 11}
    assert data['overview']['work_count'] == 66
    assert data['overview']['platform_deductions_paise'] == 22 * 8000
    assert data['occupation_insights']['TAILORING']['average_order_value_paise'] > 0
    assert data['stability']['recorded_month_count'] == 22
