"""Educational opportunity matching and deterministic planning illustrations."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from app.services.rbi_household import screen_microfinance

CATALOG = (
    {'id': 'pm-vishwakarma', 'name': 'PM Vishwakarma', 'category': 'Work and skills',
         'description': 'Support for artisans working in specified traditional trades.',
         'occupations': ('TAILOR', 'CARPENTER', 'POTTER', 'BARBER', 'BLACKSMITH', 'GOLDSMITH', 'COBBLER', 'MASON', 'WASHERMAN'),
         'questions': ('age', 'traditional_trade', 'citizenship'), 'documents': ('Identity document', 'Trade information'),
         'source': 'https://pmvishwakarma.gov.in/', 'source_note': 'Check current trade and registration conditions with a Common Service Centre.'},
    {'id': 'pm-svanidhi', 'name': 'PM SVANidhi', 'category': 'Work and credit',
         'description': 'Working capital support information for street vendors.', 'occupations': ('VENDOR', 'STREET_VENDOR'),
         'questions': ('street_vendor_status', 'local_authority_document'), 'documents': ('Street vending certificate or local authority record', 'Identity document'),
         'source': 'https://pmsvanidhi.mohua.gov.in/', 'source_note': 'Confirm current terms and local authority documentation on the official portal.'},
    {'id': 'pmmy', 'name': 'Pradhan Mantri MUDRA Yojana', 'category': 'Work and credit',
         'description': 'Institutional credit route for eligible micro enterprises; lender decides applications.',
         'occupations': ('TAILOR', 'DELIVERY', 'DAIRY', 'VENDOR', 'STREET_VENDOR', 'OTHER'),
         'questions': ('business_purpose',), 'documents': ('Identity document', 'Business purpose and cost estimate', 'Financial history'),
         'source': 'https://www.financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy', 'source_note': 'Apply through a participating lending institution.'},
    {'id': 'apy', 'name': 'Atal Pension Yojana', 'category': 'Pension',
         'description': 'Contributory pension information for eligible bank account holders.', 'occupations': (),
         'questions': ('age', 'citizenship', 'bank_account', 'income_tax_payer'), 'documents': ('Bank account', 'Identity document'),
         'source': 'https://jansuraksha.gov.in/Files/APY/ENGLISH/APY.pdf', 'source_note': 'Check contribution and enrolment details with a participating bank.'},
    {'id': 'pmjjby', 'name': 'Pradhan Mantri Jeevan Jyoti Bima Yojana', 'category': 'Insurance',
         'description': 'Life insurance information through participating banks and post offices.', 'occupations': (),
         'questions': ('age', 'bank_account'), 'documents': ('Bank or post office account', 'Identity document'),
         'source': 'https://jansuraksha.gov.in/Files/PMJJBY/ENGLISH/Rules.pdf', 'source_note': 'Verify current enrolment terms with the account provider.'},
    {'id': 'pmsby', 'name': 'Pradhan Mantri Suraksha Bima Yojana', 'category': 'Insurance',
         'description': 'Accident insurance information through participating banks and post offices.', 'occupations': (),
         'questions': ('age', 'bank_account'), 'documents': ('Bank or post office account', 'Identity document'),
         'source': 'https://jansuraksha.gov.in/Files/PMSBY/English/Rules.pdf', 'source_note': 'Verify current enrolment terms with the account provider.'},
    {'id': 'tn-welfare', 'name': 'Tamil Nadu Unorganised Workers Welfare Boards', 'category': 'Worker welfare',
         'description': 'State worker welfare registration and assistance information.', 'occupations': (),
         'questions': ('state', 'worker_board', 'registration_status'), 'documents': ('Identity document', 'Work and residence information'),
         'source': 'https://tnuwwb.tn.gov.in/', 'source_note': 'Confirm board, registration and assistance rules on the official portal.'},
)


def match(snapshot: dict, answers: dict | None = None) -> list[dict]:
    answers = answers or {}
    occupations = {x.upper() for x in snapshot.get('occupations', {})}
    found = []
    for item in CATALOG:
        matched = sorted(occupations.intersection(item['occupations']))
        missing = [q for q in item['questions'] if answers.get(q) is None]
        mismatches = []
        age = answers.get('age')
        if age is not None:
            if item['id'] == 'apy' and not 18 <= int(age) <= 40:
                mismatches.append('Recorded answer is outside the official APY joining age range of 18–40.')
            if item['id'] == 'pmjjby' and not 18 <= int(age) <= 50:
                mismatches.append('Recorded answer is outside the official PMJJBY joining age range of 18–50.')
            if item['id'] == 'pmsby' and not 18 <= int(age) <= 70:
                mismatches.append('Recorded answer is outside the official PMSBY joining age range of 18–70.')
        if item['id'] == 'apy' and answers.get('income_tax_payer') is True:
            mismatches.append('Income-tax payers cannot newly join APY under the current official rules.')
        if item['id'] == 'tn-welfare' and answers.get('state') not in (None, 'Tamil Nadu'):
            mismatches.append('This is a Tamil Nadu program; a different state was provided.')
        if item['id'] == 'pm-vishwakarma' and answers.get('traditional_trade') is False:
            mismatches.append('The worker indicated they do not practise a specified traditional trade.')
        if item['id'] == 'pm-svanidhi' and answers.get('street_vendor_status') is False:
            mismatches.append('The worker indicated they are not a street vendor.')
        status = ('Known requirement not met' if mismatches else
                  'More information required' if missing else
                  'Potentially relevant' if matched or not item['occupations'] else 'Official verification required')
        why = ([f'Recorded occupation: {", ".join(matched)}.'] if matched else
               ['General financial protection or work support information.' if not item['occupations'] else
                'Occupation match is unconfirmed.'])
        found.append({**item, 'status': status, 'why': why,
                      'requirements_supported': [f'{q}: {answers[q]}' for q in item['questions'] if q in answers],
                      'information_needed': missing, 'known_mismatches': mismatches,
                      'official_verification_required': True})
    return found


def loan_illustration(amount_paise: int, annual_rate_percent: Decimal, months: int,
                      existing_paise: int | None, snapshot: dict) -> dict:
    if (amount_paise <= 0 or months <= 0 or months > 360 or annual_rate_percent < 0
            or annual_rate_percent > 100 or (existing_paise is not None and existing_paise < 0)):
        raise ValueError('Enter a positive amount, 1–360 months and an annual rate from 0–100%.')
    principal = Decimal(amount_paise)
    rate = annual_rate_percent / Decimal(1200)
    payment = principal / months if rate == 0 else principal * rate / (1 - (1 + rate) ** (-months))
    emi = int(payment.quantize(Decimal(1), rounding=ROUND_HALF_UP))
    total_repayment = int((payment * months).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    overview = snapshot['overview']
    stability = snapshot['stability']
    monthly = stability.get('average_recorded_monthly_paise')
    business_expense = overview['business_expenses_paise']
    recorded_months = stability.get('recorded_month_count') or 0
    expense_monthly = round(business_expense / recorded_months) if recorded_months else None
    residual = monthly - expense_monthly - existing_paise - emi if monthly is not None and expense_monthly is not None and existing_paise is not None else None
    household = snapshot.get('readiness', {}).get('household_assessment')
    policy = None
    if household:
        policy = screen_microfinance(annual_income_paise=household.get('annual_income_paise'),
                                     monthly_existing_repayment_paise=household.get('monthly_existing_repayment_paise'),
                                     monthly_proposed_repayment_paise=emi,
                                     monthly_household_expense_paise=household.get('monthly_household_expense_paise'))
    return {'monthly_repayment_paise': emi, 'total_repayment_paise': total_repayment,
            'total_interest_paise': total_repayment - amount_paise,
            'recorded_average_monthly_receipts_paise': monthly,
            'illustrative_monthly_business_expenses_paise': expense_monthly,
            'existing_obligations_paise': existing_paise, 'illustrative_residual_cash_flow_paise': residual,
            'recorded_months': recorded_months, 'household_screen': policy,
            'missing_information': snapshot.get('missing_information', []) +
                (['Existing monthly obligations are needed.'] if existing_paise is None else []),
            'disclaimer': 'Illustration only. Repayment is rounded to paise and a final instalment can differ. Actual lender terms and decisions may differ. No credit score or loan approval is provided.'}


def savings_illustration(target_paise: int, months: int, saved_paise: int, snapshot: dict) -> dict:
    if target_paise <= 0 or months <= 0 or months > 600 or saved_paise < 0:
        raise ValueError('Enter a positive target, 1–600 months and non-negative savings.')
    remaining = max(0, target_paise - saved_paise)
    monthly = (remaining + months - 1) // months
    average = snapshot['stability'].get('average_recorded_monthly_paise')
    return {'target_paise': target_paise, 'already_saved_paise': saved_paise, 'months': months,
            'monthly_contribution_paise': monthly, 'recorded_average_monthly_receipts_paise': average,
            'share_of_recorded_monthly_receipts': str((Decimal(monthly) / Decimal(average)).quantize(Decimal('.001'))) if average else None,
            'irregular_income_tip': 'Set aside more in stronger recorded months and review the target in weaker months.',
            'assumptions': ['No interest or investment return assumed.', 'Monthly contribution is rounded up.',
                            'Unrecorded months are not treated as zero income.']}
