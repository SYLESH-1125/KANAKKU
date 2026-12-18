"""Isolated longitudinal fixture for Stage 3 demos; never writes to a database."""
import json
from datetime import date
from pathlib import Path
from uuid import uuid5, NAMESPACE_DNS


def fixture() -> dict:
    rows = []
    for year in (2025, 2026):
        for month in range(1, 13):
            if (year, month) in {(2025, 7), (2026, 2)}:
                continue  # unrecorded, not zero income
            seasonal = 150000 if month in (4, 10, 11) else (-45000 if month in (6, 8) else 0)
            for index, occupation in enumerate(('TAILORING', 'TUITION', 'DELIVERY')):
                value = max(25000, (180000, 130000, 90000)[index] + seasonal + ((month * 17 + index * 29) % 7 - 3) * 11000)
                received = value if index == 1 else value * (75 if month % 4 == 0 else 90) // 100
                identifier = str(uuid5(NAMESPACE_DNS, f'stage3-demo-{year}-{month}-{occupation}'))
                rows.append({'id': identifier, 'kind': 'WORK', 'occupation': occupation,
                             'status': 'COMPLETED', 'activity_date': date(year, month, 12).isoformat(),
                             'work_value_paise': value, 'received_paise': received,
                             'pending_paise': value-received, 'deductions_paise': 8000 if index == 2 else 0,
                             'evidence_count': 1 if month % 3 else 0})
            rows.append({'id': str(uuid5(NAMESPACE_DNS, f'stage3-expense-{year}-{month}')),
                         'kind': 'EXPENSE', 'activity_date': date(year, month, 16).isoformat(),
                         'category': 'BUSINESS_EXPENSE', 'amount_paise': 45000 + month * 1300})
    return {'synthetic': True, 'fixture_version': 1, 'label': 'Stage 3 isolated longitudinal demo',
            'warning': 'No baseline worker or database is modified. Missing months are unrecorded.',
            'history': rows}


if __name__ == '__main__':
    path = Path(__file__).with_name('stage3_synthetic_history.json')
    path.write_text(json.dumps(fixture(), indent=2), encoding='utf-8')
    print(path)
