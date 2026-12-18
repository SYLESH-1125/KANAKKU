from datetime import date

import pypdfium2

from app.services.stage3 import analyze
from app.services.stage3_report import build_report, render_pdf
from scripts.stage3_synthetic_history import fixture


def test_report_sections_privacy_and_pdf():
    sample = fixture()
    data = analyze(sample['history'], sample['profile'], date(2025, 1, 1),
                   date(2026, 12, 31), sample['payments'])
    report = build_report(data, sections=['income_overview', 'financial_observations',
                                          'monthly_income', 'seasonality',
                                          'authorized_household_summary'], demo_synthetic=True)
    assert [s['key'] for s in report['sections']] == [
        'income_overview', 'financial_observations', 'monthly_income', 'seasonality']
    assert len(report['sections'][2]['rows']) == 22
    assert report['sections'][1]['rows']
    assert report['demo_synthetic'] is True
    assert 'customer' in report['privacy'].lower()
    pdf = render_pdf(report)
    assert pdf.startswith(b'%PDF-')
    document = pypdfium2.PdfDocument(pdf)
    text = '\n'.join(page.get_textpage().get_text_range() for page in document)
    assert 'KANAKKU Income Report' in text
    assert 'Monthly Income' in text
    assert 'Financial Observations' in text
    assert 'SYNTHETIC DEMONSTRATION DATA' in text
    assert '2026-12' in text
    assert 'synthetic-stage3-worker' not in text


def test_passport_readiness_evidence_expenses_and_unrecorded_loans():
    sample = fixture()
    data = analyze(sample['history'], sample['profile'], date(2025, 1, 1),
                   date(2026, 12, 31), sample['payments'])
    report = build_report(data, sections=['documentation_readiness', 'evidence_summary',
                                          'expenses', 'loan_information'])
    sections = {section['key']: section['rows'] for section in report['sections']}
    assert any(row[0] == 'Supporting evidence' for row in sections['documentation_readiness'])
    assert any(row[0] == 'Selected work evidence coverage' for row in sections['evidence_summary'])
    assert any(row[0] == 'Business Expense' for row in sections['expenses'])
    assert 'does not mean' in sections['loan_information'][0][1]
    pdf = render_pdf(report)
    text = '\n'.join(page.get_textpage().get_text_range()
                     for page in pypdfium2.PdfDocument(pdf))
    assert 'Documentation Readiness' in text
    assert 'Loan Information' in text
    assert 'no debt' in text


def test_loan_section_only_uses_explicit_movements():
    sample = fixture()
    data = analyze(sample['history'], sample['profile'], date(2025, 1, 1),
                   date(2026, 12, 31), sample['payments'])
    data['movements'] = [
        {'category': 'PERSONAL_TRANSFER', 'amount_paise': 999999, 'date': '2025-01-01'},
        {'category': 'LOAN', 'direction': 'OUT', 'amount_paise': 5000, 'date': '2025-02-01'},
    ]
    rows = build_report(data, sections=['loan_information'])['sections'][0]['rows']
    assert rows[0] == ['Recorded loan outflow', '₹50.00', '2025-02-01']
    assert '999999' not in str(rows)


def test_transaction_documentation_is_optional_and_private():
    sample = fixture()
    data = analyze(sample['history'], sample['profile'], date(2025, 1, 1),
                   date(2026, 12, 31), sample['payments'])
    empty = build_report(data, sections=['transaction_documentation'])
    assert 'not included' in empty['sections'][0]['rows'][0][1]
    data['transaction_documentation'] = {
        'scored_count': 1, 'work_count': 1, 'withheld_count': 0,
        'weighted_assurance': 62, 'earned_points': 5, 'applicable_points': 8,
        'records': [{'work_id': '12345678-aaaa-bbbb-cccc-dddddddddddd',
                     'work_date': '2026-01-01', 'score': 62, 'earned_points': 5,
                     'applicable_points': 8, 'coverage': 0.75,
                     'missing_checks': ['Receipt support'], 'contradictions': [],
                     'customer_phone': '+919999999999', 'private_message': 'Sensitive message'}],
    }
    report = build_report(data, sections=['transaction_documentation'])
    rows = report['sections'][0]['rows']
    assert rows[0] == ['Assessed work', '1 of 1 records; 0 scores withheld']
    assert rows[3] == ['2026-01-01 · Work 12345678', '62/100; 5 of 8 points; 75% assessed coverage']
    pdf = render_pdf(report)
    text = '\n'.join(page.get_textpage().get_text_range()
                     for page in pypdfium2.PdfDocument(pdf))
    assert 'Transaction Documentation' in text
    assert '5 of 8 points' in text
    assert '+919999999999' not in text
    assert 'Sensitive message' not in text
