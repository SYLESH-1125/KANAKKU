"""Private, worker-scoped Stage 3 report projection and PDF rendering."""
from __future__ import annotations

from datetime import datetime, timezone
from html import escape
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether

SECTIONS = (
    'worker_profile', 'income_overview', 'occupation_breakdown', 'monthly_income',
    'expenses', 'cash_flow', 'income_stability', 'seasonality',
    'outstanding_payments', 'evidence_summary', 'unresolved_findings',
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


def build_report(data: dict, *, sections: list[str] | None = None,
                 worker_profile: dict | None = None, include_household: bool = False) -> dict:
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
    content['income_overview'] = [[label, money(overview.get(key))] for label, key in (
        ('Work performed', 'work_value_paise'), ('Money received', 'received_paise'),
        ('Outstanding balance', 'pending_paise'), ('Platform deductions', 'platform_deductions_paise'))]
    content['occupation_breakdown'] = [[name, money(v.get('received_paise')),
                                        money(v.get('pending_paise')), str(v.get('work_count', 0))]
                                       for name, v in sorted(data.get('occupations', {}).items())]
    content['monthly_income'] = [[m['month'], money(m.get('received_paise')),
                                  money(m.get('business_expenses_paise'))] for m in data.get('months', [])]
    content['expenses'] = [['Business expenses', money(overview.get('business_expenses_paise'))],
                           ['Personal expenses', money(overview.get('personal_expenses_paise'))]]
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
    content['evidence_summary'] = [['Linked payment identities, all time', money(reconciliation.get('established_canonical_receipts_paise'))],
                                   ['Unresolved payment identities', str(reconciliation.get('unresolved_payment_identity_count', 0))]]
    content['unresolved_findings'] = [['Pending discrepancies', str(readiness.get('pending_discrepancies', 0))]]
    household = readiness.get('household_assessment') if include_household and readiness.get('household_authorized') else None
    content['authorized_household_summary'] = [['Assessment availability', 'Authorized' if household else 'Not available']]
    return {'schema_version': 1, 'report_id': str(uuid4()),
            'generated_at': datetime.now(timezone.utc).isoformat(),
            'source_snapshot_version': data.get('schema_version'), 'period': data['period'],
            'sections': [{'key': key, 'title': key.replace('_', ' ').title(), 'rows': content[key]}
                         for key in chosen],
            'data_coverage': {'recorded_months': stability.get('recorded_month_count', 0),
                              'unknown_work_count': overview.get('unknown_work_count', 0),
                              'unknown_pending_count': overview.get('unknown_pending_count', 0)},
            'limitations': list(dict.fromkeys([*data.get('missing_information', []),
                                               *reconciliation.get('limitations', [])])),
            'definitions': ['Work performed is accrued value, not money received.',
                            'A linked payment identity is not independent verification of funds.',
                            'Business cash flow is recorded receipts minus recorded business expenses.',
                            'Missing periods are unrecorded, not zero income.'],
            'privacy': 'Customer contact details, messages, transcripts and receipt images are excluded.',
            'disclaimer': 'Worker-recorded financial summary; not an audited statement or lender certificate.'}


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
                             leading=15, textColor=colors.HexColor('#174b91'), spaceBefore=14)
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
    for section in report['sections']:
        rows = section['rows'] or [['No records in this section.']]
        table = Table([[Paragraph(escape(str(cell)), normal) for cell in row] for row in rows],
                      hAlign='LEFT', repeatRows=0, colWidths=None)
        table.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'),
                                   ('ROWBACKGROUNDS', (0, 0), (-1, -1), [colors.white, colors.HexColor('#eef4fc')]),
                                   ('BOTTOMPADDING', (0, 0), (-1, -1), 7),
                                   ('TOPPADDING', (0, 0), (-1, -1), 7)]))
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
