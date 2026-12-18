"""Private, worker-scoped Stage 3 report projection and PDF rendering."""
from __future__ import annotations

from datetime import UTC, datetime
from html import escape
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

SECTIONS = (
    'worker_profile', 'income_overview', 'financial_observations', 'occupation_breakdown', 'monthly_income',
    'expenses', 'cash_flow', 'income_stability', 'seasonality',
    'outstanding_payments', 'evidence_summary', 'unresolved_findings',
    'documentation_readiness', 'transaction_documentation', 'loan_information', 'trustgraph_summary',
    'authorized_household_summary',
)
DEFAULT_SECTIONS = tuple(s for s in SECTIONS if s not in ('worker_profile', 'authorized_household_summary'))


def money(paise: int | None) -> str:
    if paise is None:
        return 'Not recorded'
    value = abs(paise) / 100
    integer, dot, fraction = f'{value:.2f}'.partition('.')
    end = integer[-3:]
    beginning = integer[:-3]
    while beginning:
        end = beginning[-2:] + ',' + end
        beginning = beginning[:-2]
    return ('-' if paise < 0 else '') + '\u20b9' + end + dot + fraction


def financial_observations(data: dict) -> list[list[str]]:
    """Describe recorded facts and next actions without extrapolating sparse history."""
    overview = data['overview']
    received = int(overview.get('received_paise') or 0)
    pending = int(overview.get('pending_paise') or 0)
    deductions = int(overview.get('platform_deductions_paise') or 0)
    work_count = int(overview.get('work_count') or 0)
    rows = [['Recorded activity', f'{work_count} work records; {money(received)} received in the selected period.']]
    occupations = data.get('occupations') or {}
    if received and occupations:
        name, top = max(occupations.items(), key=lambda item: item[1].get('received_paise') or 0)
        share = round(100 * int(top.get('received_paise') or 0) / received)
        label = {'TAILOR': 'Tailoring', 'TUTOR': 'Tuition', 'DELIVERY': 'Delivery',
                 'DAIRY': 'Dairy'}.get(name, name.replace('_', ' ').title())
        rows.append(['Income contribution',
                     f'{label} contributed {money(top.get("received_paise"))} ({share}% of recorded receipts).'])
    detail = data.get('occupation_insights') or {}
    tailoring = detail.get('TAILOR') or {}
    if tailoring.get('average_order_value_paise') is not None:
        rows.append(['Tailoring orders',
                     (f'{tailoring.get("work_count", 0)} recorded orders averaged '
                      f'{money(tailoring["average_order_value_paise"])} in work value.')])
    delivery = detail.get('DELIVERY') or {}
    if delivery.get('gross_earnings_paise') is not None and delivery.get('net_settlement_paise') is not None:
        rows.append(['Delivery settlement',
                     (f'{money(delivery["gross_earnings_paise"])} gross work value; '
                      f'{money(delivery["net_settlement_paise"])} net settlement recorded.')])
    dairy = detail.get('DAIRY') or {}
    if dairy.get('quantity_litres') is not None:
        rates = sorted({line['rate_per_litre_paise'] for line in dairy.get('line_items', [])
                        if line.get('rate_per_litre_paise') is not None})
        rate_text = (money(rates[0]) if len(rates) == 1 else
                     f'{money(rates[0])}–{money(rates[-1])}') if rates else 'not recorded'
        rows.append(['Dairy quantity and rate',
                     f'{dairy["quantity_litres"]:g} litres recorded at {rate_text} per litre.'])
    elif dairy.get('missing_detail'):
        rows.append(['Dairy detail', 'Quantity and rate were not recorded; settlement differences cannot be assessed.'])
    if pending:
        count = len(data.get('collections') or [])
        rows.append(['Collection action',
                     (f'{money(pending)} remains across {count} work '
                      f'{"record" if count == 1 else "records"}. Review and follow up on saved balances.')])
    else:
        rows.append(['Collection status', 'No outstanding balance is recorded for selected work.'])
    if deductions:
        rows.append(['Platform settlement',
                     f'{money(deductions)} in deductions is recorded separately from received cash; it is not subtracted again.'])
    expenses = data.get('expenses') or []
    if expenses:
        business = int(overview.get('business_expenses_paise') or 0)
        rows.append(['Recorded cash flow',
                     (f'{money(received)} received less {money(business)} business expenses = '
                      f'{money(overview.get("net_business_cash_flow_paise"))}.')])
    else:
        rows.append(['Expense information',
                     'No expenses are recorded for this period. The displayed cash flow may be incomplete; add known costs.'])
    seasonal = data.get('seasonality') or {}
    if seasonal.get('supported') and seasonal.get('observations'):
        rows.append(['Historical pattern', str(seasonal['observations'][0]['explanation'])])
    else:
        months = int(data.get('stability', {}).get('recorded_month_count') or 0)
        rows.append(['History coverage',
                     (f'{months} recorded earning {"month" if months == 1 else "months"}. '
                      'More dated history is needed for income stability and seasonality.')])
    return rows


def build_report(data: dict, *, sections: list[str] | None = None,
                 worker_profile: dict | None = None, include_household: bool = False,
                 demo_synthetic: bool = False) -> dict:
    chosen = list(DEFAULT_SECTIONS if sections is None else sections)
    invalid = [s for s in chosen if s not in SECTIONS]
    if invalid:
        raise ValueError(f'Unknown report section: {invalid[0]}')
    if not include_household:
        chosen = [s for s in chosen if s != 'authorized_household_summary']
    overview = data['overview']
    stability = data['stability']
    readiness = data.get('readiness', {})
    reconciliation = data.get('reconciliation', {})
    content: dict[str, list[list[str]]] = {}
    content['worker_profile'] = [['Worker name', str((worker_profile or {}).get('name') or 'Not provided')],
                                 ['Occupations', ', '.join((worker_profile or {}).get('occupations') or []) or 'Not provided']]
    if (worker_profile or {}).get('state'):
        content['worker_profile'].append(['State', str(worker_profile['state'])])
    if demo_synthetic and (worker_profile or {}).get('district'):
        content['worker_profile'].append(['District', str(worker_profile['district'])])
    if demo_synthetic:
        content['worker_profile'].append(['Record context', 'Synthetic demonstration account'])
    content['income_overview'] = [[label, money(overview.get(key))] for label, key in (
        ('Work performed', 'work_value_paise'), ('Money received', 'received_paise'),
        ('Outstanding balance', 'pending_paise'), ('Platform deductions', 'platform_deductions_paise'))]
    content['financial_observations'] = financial_observations(data)
    content['occupation_breakdown'] = [[name, money(v.get('received_paise')),
                                        money(v.get('pending_paise')), str(v.get('work_count', 0))]
                                       for name, v in sorted(data.get('occupations', {}).items())]
    content['monthly_income'] = [[m['month'], money(m.get('received_paise')),
                                  money(m.get('business_expenses_paise'))] for m in data.get('months', [])]
    content['expenses'] = [['Business expenses', money(overview.get('business_expenses_paise'))],
                           ['Personal expenses', money(overview.get('personal_expenses_paise'))]]
    expense_categories: dict[str, int] = {}
    for expense in data.get('expenses') or []:
        category = str(expense.get('category') or 'Unclassified').replace('_', ' ').title()
        expense_categories[category] = expense_categories.get(category, 0) + int(expense.get('amount_paise') or 0)
    content['expenses'].extend([category, money(amount)] for category, amount in sorted(expense_categories.items()))
    if not expense_categories:
        content['expenses'].append(['Coverage', 'No itemized expenses recorded; spending may be incomplete.'])
    content['cash_flow'] = [['Net business cash flow', money(overview.get('net_business_cash_flow_paise'))],
                            ['Recorded remaining cash flow', money(overview.get('recorded_remaining_cash_flow_paise'))]]
    content['income_stability'] = [['Recorded earning months', str(stability.get('recorded_month_count', 0))],
                                   ['Average recorded month', money(stability.get('average_recorded_monthly_paise'))],
                                   ['Median recorded month', money(stability.get('median_recorded_monthly_paise'))],
                                   ['Variability', str(stability.get('coefficient_of_variation') or 'Insufficient history')]]
    seasonal = data.get('seasonality', {}).get('observations') or []
    content['seasonality'] = [[str(item.get('explanation') or item)] for item in seasonal] or [[str(stability.get('seasonality') or 'Insufficient comparable history.')]]
    content['outstanding_payments'] = [[str(c.get('occupation') or 'Work'),
                                        money(c.get('pending_paise')),
                                        str(c.get('due_date') or 'No due date')]
                                       for c in data.get('collections', [])]
    evidence_indicator = next((item for item in readiness.get('indicators', [])
                               if item.get('name') == 'Supporting evidence'), None)
    content['evidence_summary'] = [
        ['Selected work evidence coverage', str(evidence_indicator.get('detail')) if evidence_indicator else
         'Not available for the selected period'],
        ['Linked payment identities, all time', money(reconciliation.get('established_canonical_receipts_paise'))],
        ['Unresolved payment identities', str(reconciliation.get('unresolved_payment_identity_count', 0))],
        ['Assurance limit', 'Linked evidence and payment identities do not independently verify income.'],
    ]
    content['unresolved_findings'] = [['Pending discrepancies', str(readiness.get('pending_discrepancies', 0))]]
    content['documentation_readiness'] = [
        [str(item.get('name') or 'Indicator'),
         (f'{item.get("state") or "Under review"}. {item.get("detail") or "No detail recorded"}. '
          f'Next: {item.get("action") or "Review records"}.')]
        for item in readiness.get('indicators', [])
    ] or [['Documentation', 'No readiness indicators available.']]
    movements = data.get('movements') or []
    loans = [item for item in movements if item.get('category') == 'LOAN']
    content['loan_information'] = [
        ['Recorded loan inflow' if item.get('direction') == 'IN' else 'Recorded loan outflow',
         money(item.get('amount_paise')), str(item.get('date') or 'Date not recorded')]
        for item in loans
    ] or [['Recorded loan information', ('No explicit loan movement information is available in this report. '
           'This does not mean the worker has no debt.')]]
    content['loan_information'].append(
        ['Assessment limit', 'This report does not determine affordability, eligibility or lender decisions.'])
    content['documentation_readiness'].append(
        ['KANAKKU score', 'No numeric credit score is assigned; documentation indicators are descriptive.'])
    graph = data.get('trustgraph_summary') or {}
    content['trustgraph_summary'] = [
        ['Current work assessed', f'{graph.get("assessed_count", 0)} of {graph.get("work_count", 0)} selected work records'],
        ['Open contradictions', str(graph.get('open_contradictions', 0))],
        ['Open evidence gaps', str(graph.get('open_evidence_gaps', 0))],
        ['Resolved findings', str(graph.get('resolved_findings', 0))],
        ['Assurance limit', 'TrustGraph shows relationships and findings, not independently verified income.'],
    ] if graph else [['Assessment status', 'TrustGraph summary is unavailable for this report.']]
    documentation = data.get('transaction_documentation') or {}
    score = documentation.get('weighted_assurance')
    content['transaction_documentation'] = [] if not documentation else [
        ['Assessed work', (f'{documentation.get("scored_count", 0)} of {documentation.get("work_count", 0)} records; '
         f'{documentation.get("withheld_count", 0)} scores withheld')],
        ['Documentation assurance', f'{score}/100' if score is not None else 'Insufficient assessment coverage'],
        ['Calculation', (f'{documentation.get("earned_points", 0):g} earned of '
         f'{documentation.get("applicable_points", 0)} applicable weighted points; '
         'not-applicable checks excluded')],
    ]
    if not documentation:
        content['transaction_documentation'].append(
            ['Assessment availability', 'Per-work documentation assessment was not included in this snapshot.'])
    for assessment in documentation.get('records', [])[:12]:
        label = f'{assessment["work_date"]} · Work {assessment["work_id"][:8]}'
        value = (f'{assessment["score"]}/100; '
                 f'{assessment["earned_points"]:g} of {assessment["applicable_points"]} points; '
                 f'{round(100 * assessment["coverage"])}% assessed coverage'
                 if assessment['score'] is not None else 'Score withheld: insufficient coverage')
        content['transaction_documentation'].append([label, value])
        if assessment['missing_checks']:
            content['transaction_documentation'].append(
                ['Review', ', '.join(assessment['missing_checks'][:4])])
        if assessment['contradictions']:
            content['transaction_documentation'].append(
                ['Open contradiction', '; '.join(assessment['contradictions'][:2])])
    if len(documentation.get('records', [])) > 12:
        content['transaction_documentation'].append(
            ['Detailed work shown', 'Latest 12 records; summary includes all selected work.'])
    content['transaction_documentation'].append(
        ['Interpretation', ('This versioned demonstration score describes documentation assurance only. '
         'It is not a credit score, fraud probability, issuer verification or independent audit.')])
    household = readiness.get('household_assessment') if include_household and readiness.get('household_authorized') else None
    content['authorized_household_summary'] = [['Assessment availability', 'Authorized' if household else 'Not available']]
    return {'schema_version': 1, 'report_id': str(uuid4()), 'demo_synthetic': demo_synthetic,
            'generated_at': datetime.now(UTC).isoformat(),
            'source_snapshot_version': data.get('schema_version'), 'period': data['period'],
            'sections': [{'key': key, 'title': key.replace('_', ' ').title(), 'rows': content[key]}
                         for key in chosen],
            'data_coverage': {'recorded_months': stability.get('recorded_month_count', 0),
                              'unknown_work_count': overview.get('unknown_work_count', 0),
                              'unknown_pending_count': overview.get('unknown_pending_count', 0)},
            'limitations': list(dict.fromkeys([*data.get('missing_information', []),
                                               *(item for item in reconciliation.get('limitations', [])
                                                 if item != 'Expenses are all-time totals; no reporting period was selected.')])),
            'definitions': ['Work performed is accrued value, not money received.',
                            'A linked payment identity is not independent verification of funds.',
                            'Business cash flow is recorded receipts minus recorded business expenses.',
                            'Missing periods are unrecorded, not zero income.'],
            'privacy': 'Customer contact details, messages, transcripts and receipt images are excluded.',
            'disclaimer': ('Synthetic demonstration data. ' if demo_synthetic else '') +
                          'Worker-recorded financial summary; not an audited statement or lender certificate.'}


def _font() -> str:
    if 'Stage3Unicode' not in pdfmetrics.getRegisteredFontNames():
        for path in (Path('C:/Windows/Fonts/ARIALUNI.ttf'), Path('C:/Windows/Fonts/arial.ttf')):
            if path.exists():
                pdfmetrics.registerFont(TTFont('Stage3Unicode', str(path)))
                break
        else:
            return 'Helvetica'
    return 'Stage3Unicode'


def render_pdf(report: dict) -> bytes:
    """Make a paginated PDF. The section projection has already removed private fields."""
    stream = BytesIO()
    font = _font()
    style = getSampleStyleSheet()
    title = ParagraphStyle('title3', parent=style['Title'], fontName=font, fontSize=19,
                           leading=24, textColor=colors.HexColor('#174b91'), alignment=TA_CENTER)
    heading = ParagraphStyle('heading3', parent=style['Heading2'], fontName=font, fontSize=11,
                             leading=15, textColor=colors.HexColor('#174b91'), spaceBefore=11,
                             keepWithNext=1)
    normal = ParagraphStyle('normal3', parent=style['Normal'], fontName=font, fontSize=9, leading=13)
    small = ParagraphStyle('small3', parent=normal, fontSize=7, leading=10,
                           textColor=colors.HexColor('#50657b'))
    document = SimpleDocTemplate(stream, pagesize=A4, rightMargin=39, leftMargin=39,
                                 topMargin=40, bottomMargin=45,
                                 title='KANAKKU Income Report')
    story = [Paragraph('KANAKKU Income Report', title), Spacer(1, 8),
             Paragraph(f"Report {escape(report['report_id'])} · Generated {escape(report['generated_at'][:10])}", small),
             Paragraph(f"Period: {escape(report['period']['start'])} to {escape(report['period']['end'])}", normal),
             Paragraph(escape(report['privacy']), small)]
    if report.get('demo_synthetic'):
        story.append(Paragraph('SYNTHETIC DEMONSTRATION DATA', heading))
    for section in report['sections']:
        rows = section['rows'] or [['No records in this section.']]
        table = Table([[Paragraph(escape(str(cell)), normal) for cell in row] for row in rows],
                      hAlign='LEFT', repeatRows=0, colWidths=None)
        table.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'),
                                   ('ROWBACKGROUNDS', (0, 0), (-1, -1), [colors.white, colors.HexColor('#eef4fc')]),
                                   ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
                                   ('TOPPADDING', (0, 0), (-1, -1), 5)]))
        story.extend([Paragraph(escape(section['title']), heading), table])
    story.append(Paragraph('Coverage and limitations', heading))
    story.append(Paragraph(f"Recorded earning months: {report['data_coverage']['recorded_months']}", normal))
    for item in report['definitions'] + report['limitations'] + [report['disclaimer']]:
        story.append(Paragraph('• ' + escape(item), small))
    def page(canvas, doc):
        canvas.setFont(font, 8)
        canvas.setFillColor(colors.HexColor('#50657b'))
        canvas.drawRightString(A4[0] - 39, 25, f"Page {doc.page}")
    document.build(story, onFirstPage=page, onLaterPages=page)
    return stream.getvalue()
