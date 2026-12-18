import type { InboxAction } from '@/api/stage2';
import { groupInboxActions, inboxTitle, visibleInboxActions } from './inbox-presentation';

const action = (id: string, reason: string, version = 1): InboxAction => ({
  id, source_stage: 'STAGE2', related_type: 'PAYMENT_CLAIM', related_id: 'payment-1',
  work_event_id: 'work-1', related_version: version, action_type: 'REVIEW',
  reason_code: reason, explanation: 'Review this record.', resolutions: [],
  status: 'OPEN', created_at: `2026-01-0${version}T00:00:00Z`,
});

test('groups distinct findings for the same work without losing their identities', () => {
  const groups = groupInboxActions([action('mismatch', 'EVIDENCE_AMOUNT_MISMATCH'),
    action('dispute', 'CUSTOMER_DISPUTE'),
    { ...action('other', 'CUSTOMER_DISPUTE'), work_event_id: 'work-2', related_id: 'payment-2' }]);
  expect(groups).toHaveLength(2);
  expect(groups[0].items.map((item) => item.id)).toEqual(['mismatch', 'dispute']);
});

test('counts equivalent amount findings once while preserving both explanations', () => {
  const [group] = groupInboxActions([action('ocr', 'EVIDENCE_AMOUNT_MISMATCH'),
    action('observation', 'EVIDENCE_OBSERVATION_MISMATCH')]);
  expect(group.issueCount).toBe(1);
  expect(group.items).toHaveLength(2);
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
