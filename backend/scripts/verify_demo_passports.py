"""Create and check three synthetic demo passports from the isolated database."""
from datetime import date

import pypdfium2

from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool
from app.services.stage3_report import SECTIONS, render_pdf
from app.services.stage4_consent import preview


def main() -> None:
    settings = get_settings()
    allowed = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    if not settings.demo_enabled or settings.local_database_dir.resolve() != allowed:
        raise SystemExit('Refusing to read outside the isolated integration demo database.')
    output = BACKEND_DIR / 'var' / 'demo-passports'
    output.mkdir(parents=True, exist_ok=True)
    expected = {
        '+919000000001': ('meena', '₹5,250.00', '₹4,650.00', '₹600.00', '₹300.00', '₹4,350.00'),
        '+919000000002': ('arun', '₹5,000.00', '₹4,700.00', '₹0.00', '₹850.00', '₹3,850.00'),
        '+919000000003': ('ramesh', '₹2,500.00', '₹1,700.00', '₹800.00', '₹400.00', '₹1,300.00'),
    }
    selected = [section for section in SECTIONS if section != 'authorized_household_summary']
    with open_pool(settings) as pool, pool.connection() as db:
        for phone, (name, work, received, pending, expenses, cash_flow) in expected.items():
            row = db.execute('select id from workers where phone=%s and demo_synthetic=true',
                             (phone,)).fetchone()
            if not row:
                raise AssertionError(f'Missing synthetic worker {name}')
            report = preview(db, row[0], selected, date(2026, 1, 1), date(2026, 12, 31))
            sections = {item['key']: item['rows'] for item in report['sections']}
            assert [value for _, value in sections['income_overview'][:3]] == [work, received, pending]
            assert sections['expenses'][0] == ['Business expenses', expenses]
            assert sections['cash_flow'][0] == ['Net business cash flow', cash_flow]
            assert sections['financial_observations']
            assert sections['documentation_readiness']
            assert sections['loan_information'][0][0] == 'Recorded loan information'
            assert report['disclaimer'].startswith('Synthetic demonstration data.')
            pdf = render_pdf(report)
            assert pdf.startswith(b'%PDF-')
            path = output / f'{name}-income-passport.pdf'
            path.write_bytes(pdf)
            document = pypdfium2.PdfDocument(pdf)
            text = '\n'.join(page.get_textpage().get_text_range() for page in document)
            assert 'Financial Observations' in text
            assert 'Synthetic demonstration data' in text
            assert 'Customer phone' not in text
            summary = (f'{name}: {work} work, {received} received, {pending} pending, '
                       f'{expenses} business expenses, {cash_flow} business cash flow; '
                       f'{len(document)} PDF pages; {path}')
            print(summary.replace('₹', 'INR '))


if __name__ == '__main__':
    main()
