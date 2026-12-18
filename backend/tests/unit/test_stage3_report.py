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
