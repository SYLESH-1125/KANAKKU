import type { Acknowledgement, MoneyRecord } from '@/db/records';
import type { MessageKey } from '@/i18n/messages';
import { palettes } from '@/theme/colors';
import { answeredBy, evidenceLabel } from '@/utils/evidence';
import { formatMoney } from '@/utils/money';
import { sharePdf } from '@/utils/share-pdf';
import { readSignature } from '@/utils/signature';

// The customer gets the same receipt whatever the worker's own look is.
const colors = palettes.blue;

type Words = {
  t: (key: MessageKey) => string;
  formatDay: (day: string) => string;
  formatTime: (timestamp: string) => string;
};

type Receipt = {
  record: MoneyRecord;
  /** The customer's newest answer, if there is one. */
  acknowledgement: Acknowledgement | undefined;
  workerName: string | null;
};

/** Names and descriptions are typed by people, so none of it may act as HTML. */
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** What a receipt says, the same on the screen and on paper. */
export function receiptContent(
  { record, acknowledgement, workerName }: Receipt,
  { t, formatDay, formatTime }: Words
) {
  // An answer about older details must not appear to support the details printed here.
  const answer =
    record.evidenceStatus === 'CUSTOMER_CORROBORATED' || record.evidenceStatus === 'DISPUTED'
      ? acknowledgement
      : undefined;
  const all: [MessageKey, string | null][] = [
    ['work', record.description],
    ['date', formatDay(record.occurredOn)],
    ['doneDay', record.completedOn ? formatDay(record.completedOn) : null],
    ['howPaid', t(record.paymentMethod)],
    ['paymentPart', record.partPayment ? t('partPayment') : null],
    ['kindOfMoney', t(record.category)],
    [record.direction === 'IN' ? 'customer' : 'recipient', record.customerName],
    ['source', t(record.source)],
    ['bankReference', record.receiptReference],
    ['recordedBy', workerName || null],
    ['recordedAt', formatTime(record.recordedAt)],
    ['recordNumber', record.publicId],
  ];
  const proof = [
    t(evidenceLabel(record.evidenceStatus)),
    answer && t(answeredBy(answer.method)),
    answer && formatTime(answer.answeredAt),
  ];
  return {
    rows: all.filter((row): row is [MessageKey, string] => row[1] !== null),
    proof: proof.filter((line): line is string => Boolean(line)),
    signature: readSignature(answer?.signature ?? null),
  };
}

export function receiptHtml(receipt: Receipt, words: Words): string {
  const { record } = receipt;
  const { t } = words;
  const { rows, proof, signature } = receiptContent(receipt, words);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
  @page { margin: 18mm; }
  body { font-family: sans-serif; color: ${colors.ink}; line-height: 1.6; }
  h1 { font-size: 20px; margin: 0; color: ${colors.brand}; }
  .amount { font-size: 40px; font-weight: 700; margin: 12px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 8px 0; border-bottom: 1px solid ${colors.line}; vertical-align: top; }
  td:first-child { color: ${colors.inkSoft}; width: 40%; padding-right: 12px; }
  .proof { margin-top: 20px; font-weight: 700; }
  .proof div + div { font-weight: 400; }
  .note { margin-top: 20px; color: ${colors.inkSoft}; font-size: 13px; }
</style></head><body>
<h1>KANAKKU ${escape(t('receipt'))}</h1>
${record.cancelled ? `<p><strong>${escape(t('cancelled'))}</strong></p>` : ''}
<div class="amount">${escape(formatMoney(record.amountPaise))}</div>
<table>${rows
    .map(([label, value]) => `<tr><td>${escape(t(label))}</td><td>${escape(value)}</td></tr>`)
    .join('')}</table>
<div class="proof">${proof.map((line) => `<div>${escape(line)}</div>`).join('')}</div>
${
  signature
    ? `<svg viewBox="0 0 ${signature.width} ${signature.height}" width="220"><path d="${signature.path}" fill="none" stroke="${colors.ink}" stroke-width="2.5" stroke-linecap="round"/></svg>`
    : ''
}
<p class="note">${escape(t('receiptNote'))}</p>
</body></html>`;
}

export async function shareReceipt(receipt: Receipt, words: Words): Promise<void> {
  const html = receiptHtml(receipt, words);
  await sharePdf(html, receipt.record.publicId);
}
