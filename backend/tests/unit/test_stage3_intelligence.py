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


def test_financial_class_and_allocation_identity_control_receipts():
    row = {'id': 'work', 'kind': 'WORK', 'status': 'COMPLETED', 'occupation': 'DELIVERY',
           'activity_date': '2026-10-01', 'work_value_paise': 10000,
           'received_paise': 10000, 'pending_paise': 0}
    def payment(allocation_id, financial_class, claim_kind='RECEIPT', paid_at='2026-10-02'):
        return {'allocation_id': allocation_id, 'id': allocation_id, 'financial_class': financial_class,
                'claim_kind': claim_kind, 'status': 'REPORTED_RECEIVED', 'paid_at': paid_at,
                'method': 'UPI', 'allocated_paise': 1000}
    payments = {'work': [payment('income', 'WORK_INCOME'), payment('income', 'WORK_INCOME'),
                         payment('loan', 'LOAN_RECEIVED'), payment('transfer', 'PERSONAL_TRANSFER'),
                         payment('gross', 'WORK_INCOME', 'PLATFORM_GROSS'),
                         payment('refund', 'WORK_INCOME', 'REFUND'),
                         payment('undated', 'WORK_INCOME', paid_at=None)]}
    data = analyze([row], {'schema_version': 2}, date(2026, 10, 1), date(2026, 10, 31), payments)
    assert data['overview']['received_paise'] == 1000
    assert data['payment_methods'] == {'UPI': 1000}
    assert any('lack payment dates' in line for line in data['missing_information'])


def test_expense_claim_classification_and_dairy_stored_lines():
    rows = [
        {'id': 'milk', 'kind': 'WORK', 'status': 'COMPLETED', 'occupation': 'DAIRY',
         'activity_date': '2026-12-10', 'work_value_paise': 250000,
         'received_paise': 0, 'pending_paise': 250000,
         'line_items': [{'quantity': '50', 'unit': 'L', 'agreed_amount_paise': 200000},
                        {'quantity': '10', 'unit': 'L', 'agreed_amount_paise': 50000}]},
        {'id': 'materials', 'kind': 'EXPENSE', 'category': 'MATERIALS',
         'financial_class': 'BUSINESS_EXPENSE', 'amount_paise': 10000, 'activity_date': '2026-12-11'},
        {'id': 'food', 'kind': 'EXPENSE', 'category': 'FOOD',
         'financial_class': 'HOUSEHOLD_EXPENSE', 'amount_paise': 2000, 'activity_date': '2026-12-11'},
        {'id': 'household', 'kind': 'EXPENSE', 'category': 'HOUSEHOLD_EXPENSE',
         'financial_class': 'BUSINESS_EXPENSE', 'amount_paise': 4000, 'activity_date': '2026-12-11'},
        {'id': 'unclassified', 'kind': 'EXPENSE', 'category': 'OTHER',
         'amount_paise': 3000, 'activity_date': '2026-12-11'},
    ]
    data = analyze(rows, {'schema_version': 2}, date(2026, 12, 1), date(2026, 12, 31))
    assert data['overview']['business_expenses_paise'] == 10000
    assert data['overview']['personal_expenses_paise'] == 6000
    dairy = data['occupation_insights']['DAIRY']
    assert dairy['quantity_litres'] == 60
    assert dairy['line_items'][0]['rate_per_litre_paise'] == 4000
    assert dairy['line_items'][1]['rate_per_litre_paise'] == 5000
