import type { InboxAction } from '@/api/stage2';
import { inboxTitle, visibleInboxActions } from './inbox-presentation';

const action = (id: string, reason: string, version = 1): InboxAction => ({
  id, source_stage: 'STAGE2', related_type: 'PAYMENT_CLAIM', related_id: 'payment-1',
  work_event_id: 'work-1', related_version: version, action_type: 'REVIEW',
  reason_code: reason, explanation: 'Review this record.', resolutions: [],
  status: 'OPEN', created_at: `2026-01-0${version}T00:00:00Z`,
});

test('keeps material issues and shows only the newest action for one issue', () => {
  const visible = visibleInboxActions([
    action('optional', 'PAYMENT_SUPPORT_MISSING'),
    action('old', 'EVIDENCE_AMOUNT_MISMATCH'),
    action('new', 'EVIDENCE_AMOUNT_MISMATCH', 2),
    { ...action('other', 'CUSTOMER_DISPUTE'), related_id: 'work-2' },
  ]);
  expect(visible.map((item) => item.id)).toEqual(['new', 'other']);
  expect(inboxTitle(visible[0])).toBe('These amounts are different');
});
