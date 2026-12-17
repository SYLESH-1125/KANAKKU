import type { MoneyRecord } from '@/db/records';
import type { MessageKey } from '@/i18n/messages';
import { isCountedWork } from '@/money-facts/months';
import { scoreParts, type Score } from '@/money-facts/score';
import { findTrustWarnings, type TrustWarnings } from '@/money-facts/trust';
import type { FamilyMember } from '@/profile/family';
import type { Profile } from '@/profile/profile';
import { palettes } from '@/theme/colors';
import { monthBefore, monthOf, type Day, type Month } from '@/utils/dates';
import { formatMoney } from '@/utils/money';

const colors = palettes.blue;

export const reportParts = [
  'partWorker',
  'partIncome',
  'partProof',
  'partSpending',
  'partScore',
] as const;
export type ReportPart = (typeof reportParts)[number];
export const periods = ['3', '6', '12'] as const;

export type Report = {
  madeOn: Day;
  recipient: string;
  sections: { title: string; rows: [label: string, value: string][] }[];
  /** What the reader should know is not there. */
  missing: string[];
  /** Patterns that can make income look larger than it is. Always shown: the worker cannot hide them. */
  warnings: string[];
};

type Words = {
  t: (key: MessageKey) => string;
  formatDay: (day: Day) => string;
  formatMonth: (month: Month, style: 'long' | 'short') => string;
};

type Facts = { records: MoneyRecord[]; score: Score; today: Day; family?: FamilyMember[] };
type Wanted = { parts: ReportPart[]; months: number; recipient: string };

/** Everything the report says. The screen and the PDF both show exactly this and nothing else. */
export function makeReport(
  { records, score, today, family = [] }: Facts,
  profile: Profile,
  { parts, months, recipient }: Wanted,
  { t, formatMonth }: Words
): Report {
  const last = monthOf(today);
  const period = Array.from({ length: months }, (_, n) => monthBefore(last, months - 1 - n));
  const here = records.filter(
    (record) =>
      !record.cancelled && monthOf(record.occurredOn) >= period[0] && record.occurredOn <= today
  );
  const checks = findTrustWarnings(here, family);
  const returned = new Set([...checks.returned, ...checks.family].map(({ id }) => id));
  // Money paid straight back was never earned.
  const work = here.filter((record) => isCountedWork(record) && !returned.has(record.id));
  const sum = (list: MoneyRecord[]) =>
    formatMoney(list.reduce((total, record) => total + record.amountPaise, 0));
  const of = (...categories: MoneyRecord['category'][]) =>
    here.filter(({ category }) => categories.includes(category));
  const proven = (...statuses: MoneyRecord['evidenceStatus'][]) =>
    work.filter(({ evidenceStatus }) => statuses.includes(evidenceStatus));
  const disputed = here.filter(({ evidenceStatus }) => evidenceStatus === 'DISPUTED');

  const all: Record<ReportPart, [string, string][]> = {
    partWorker: [
      [t('yourName'), profile.name.trim()],
      [t('yourWork'), profile.occupations.map((one) => t(one)).join(', ')],
      [t('experience'), profile.experience ? t(profile.experience) : ''],
      [t('state'), [profile.place, profile.district, profile.state].filter(Boolean).join(', ')],
    ],
    partIncome: [
      ...period.map((month): [string, string] => [
        month === last
          ? `${formatMonth(month, 'long')} (${t('flowSoFar')})`
          : formatMonth(month, 'long'),
        sum(work.filter(({ occurredOn }) => monthOf(occurredOn) === month)),
      ]),
      [t('reportTotal'), sum(work)],
      [t('workingDays'), String(new Set(work.map(({ occurredOn }) => occurredOn)).size)],
    ],
    partProof: [
      [t('proofDigital'), sum(proven('DIGITALLY_RECORDED', 'FIELD_CORROBORATED'))],
      [
        t('proofCustomerOwnPhone'),
        sum(
          proven('CUSTOMER_CORROBORATED').filter(
            ({ confirmMethod }) => confirmMethod === 'CUSTOMER_LINK'
          )
        ),
      ],
      [
        t('proofOnWorkerPhone'),
        sum(
          proven('CUSTOMER_CORROBORATED').filter(
            ({ confirmMethod }) => confirmMethod !== 'CUSTOMER_LINK'
          )
        ),
      ],
      [t('proofDeclared'), sum(proven('WORKER_DECLARED', 'INSUFFICIENT_EVIDENCE'))],
      [t('reportDisputed'), String(disputed.length)],
    ],
    partSpending: [
      [t('BUSINESS_EXPENSE'), sum(of('BUSINESS_EXPENSE'))],
      [t('HOUSEHOLD_EXPENSE'), sum(of('HOUSEHOLD_EXPENSE'))],
      [t('LOAN_RECEIVED'), sum(of('LOAN_RECEIVED'))],
      [t('LOAN_REPAYMENT'), sum(of('LOAN_REPAYMENT'))],
    ],
    partScore: [
      [t('healthTitle'), score.total === null ? t('scoreNotYet') : `${score.total} / 100`],
      ...score.lines.map(({ part, points }): [string, string] => [
        t(`part_${part}`),
        `${points ?? '–'} / ${scoreParts[part]}`,
      ]),
    ],
  };

  const monthsWithWork = new Set(work.map(({ occurredOn }) => monthOf(occurredOn))).size;
  return {
    madeOn: today,
    recipient: recipient.trim(),
    sections: reportParts
      .filter((part) => parts.includes(part))
      .map((part) => ({ title: t(part), rows: all[part].filter(([, value]) => value !== '') })),
    missing: [
      ...(monthsWithWork < months
        ? [
            t('missingMonths')
              .replace('{n}', String(monthsWithWork))
              .replace('{all}', String(months)),
          ]
        : []),
      ...(of('BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE').length === 0 ? [t('missingSpending')] : []),
      ...(profile.name.trim() ? [] : [t('missingName')]),
    ],
    warnings: trustLines(checks, t),
  };
}

/** The trust warnings in words, for the score screen and the report. */
export function trustLines(checks: TrustWarnings, t: (key: MessageKey) => string): string[] {
  const { family, returned, sharedConfirmer, mainPayer } = checks;
  return [
    ...(family.length > 0 ? [t('trustFamily').replace('{n}', String(family.length))] : []),
    ...(returned.length > 0 ? [t('trustReturned').replace('{n}', String(returned.length))] : []),
    ...(sharedConfirmer.length > 0
      ? [t('trustShared').replace('{n}', String(sharedConfirmer.length))]
      : []),
    ...(mainPayer
      ? [
          t('trustMainPayer')
            .replace('{name}', mainPayer.name)
            .replace('{share}', String(Math.round(mainPayer.share * 100))),
        ]
      : []),
  ];
}

/** Names and descriptions are typed by people, so none of it may act as HTML. */
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function reportHtml(report: Report, { t, formatDay }: Words): string {
  const lines = [
    `${t('reportMade')}: ${formatDay(report.madeOn)}`,
    report.recipient && `${t('reportFor')}: ${report.recipient}`,
  ].filter(Boolean);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
  @page { margin: 16mm; }
  body { font-family: sans-serif; color: ${colors.ink}; line-height: 1.5; }
  h1 { font-size: 22px; margin: 0; color: ${colors.brand}; }
  h2 { font-size: 16px; margin: 22px 0 4px; }
  section { break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 6px 0; border-bottom: 1px solid ${colors.line}; vertical-align: top; }
  td:last-child { text-align: right; font-weight: 600; }
  .note { margin-top: 20px; color: ${colors.inkSoft}; font-size: 13px; }
</style></head><body>
<h1>KANAKKU ${escape(t('passportTitle'))}</h1>
${lines.map((line) => `<div>${escape(line)}</div>`).join('')}
${report.sections
  .map(
    ({ title, rows }) =>
      `<section><h2>${escape(title)}</h2><table>${rows
        .map(([label, value]) => `<tr><td>${escape(label)}</td><td>${escape(value)}</td></tr>`)
        .join('')}</table></section>`
  )
  .join('')}
${
  report.missing.length > 0
    ? `<section><h2>${escape(t('reportMissing'))}</h2><ul>${report.missing.map((line) => `<li>${escape(line)}</li>`).join('')}</ul></section>`
    : ''
}
<section><h2>${escape(t('trustTitle'))}</h2>${
    report.warnings.length > 0
      ? `<ul>${report.warnings.map((line) => `<li>${escape(line)}</li>`).join('')}</ul>`
      : `<p>${escape(t('trustNone'))}</p>`
  }</section>
<p class="note">${escape(t('passportNote'))}</p>
</body></html>`;
}
