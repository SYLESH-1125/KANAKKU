import type { EvidenceStatus } from '@/components/stitch';
import type { Acknowledgement, MoneyRecord } from '@/db/records';
import type { MessageKey } from '@/i18n/messages';

/** The statuses a record can have today. SMS, statements and field checks come later. */
const labels: Partial<Record<EvidenceStatus, MessageKey>> = {
  WORKER_DECLARED: 'proofDeclared',
  CUSTOMER_CORROBORATED: 'proofCustomer',
  DIGITALLY_RECORDED: 'proofDigital',
  FIELD_CORROBORATED: 'proofField',
  DISPUTED: 'proofDisputed',
};

export const evidenceLabel = (status: EvidenceStatus): MessageKey =>
  labels[status] ?? 'proofDeclared';

/** How a customer gave their answer. */
export const answeredBy = (method: Acknowledgement['method']): MessageKey =>
  method === 'CUSTOMER_LINK'
    ? 'byLink'
    : method === 'WORKER_PHONE_SIGNATURE'
      ? 'bySignature'
      : 'byTap';

/** Why a record has the status it has, in words the worker can repeat to someone else. */
export function evidenceReason(
  { evidenceStatus, receiptFile, billFile }: MoneyRecord,
  acknowledgements: Acknowledgement[]
): MessageKey {
  if (evidenceStatus === 'DISPUTED') return 'whyDisputed';
  if (evidenceStatus === 'CUSTOMER_CORROBORATED') {
    return acknowledgements[0]?.method === 'CUSTOMER_LINK' ? 'whyAgreedLink' : 'whyAgreed';
  }
  if (evidenceStatus === 'DIGITALLY_RECORDED') return 'whyDigital';
  if (receiptFile) return 'whyReceiptWeak';
  if (billFile) return 'whyBill';
  return acknowledgements.length > 0 ? 'whyChanged' : 'whyDeclared';
}
