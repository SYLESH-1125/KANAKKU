import type { InboxAction } from '@/api/stage2';

// Missing optional proof belongs on the transaction, not in the action Inbox.
// Reassessment can create a newer action for the same record; show only its latest version.
export function visibleInboxActions(actions: InboxAction[]): InboxAction[] {
  const latest = new Map<string, InboxAction>();
  for (const action of actions) {
    if (action.reason_code === 'PAYMENT_SUPPORT_MISSING') continue;
    const key = `${action.related_type}:${action.related_id}:${action.reason_code}`;
    const previous = latest.get(key);
    if (!previous || action.related_version > previous.related_version ||
        (action.related_version === previous.related_version && action.created_at > previous.created_at)) {
      latest.set(key, action);
    }
  }
  return [...latest.values()].sort((left, right) => right.created_at.localeCompare(left.created_at));
}

export function inboxTitle(action: InboxAction): string {
  if (action.reason_code.includes('MISMATCH')) return 'These amounts are different';
  if (action.reason_code === 'CUSTOMER_DISPUTE') return 'Your customer responded';
  if (action.reason_code === 'IMPORT_NEEDS_REVIEW') return 'Review imported money';
  if (action.reason_code === 'MOVEMENT_PURPOSE_REVIEW') return 'Check this money movement';
  return 'Please check these details';
}

export function groupInboxActions(actions: InboxAction[]) {
  const groups = new Map<string, InboxAction[]>();
  for (const action of visibleInboxActions(actions)) {
    const key = action.work_event_id ? `work:${action.work_event_id}` : `${action.related_type}:${action.related_id}`;
    groups.set(key, [...(groups.get(key) ?? []), action]);
  }
  return [...groups].map(([id, items]) => ({ id, items,
    issueCount: new Set(items.map((item) => `${item.related_type}:${item.related_id}:${
      ['EVIDENCE_AMOUNT_MISMATCH', 'EVIDENCE_OBSERVATION_MISMATCH'].includes(item.reason_code)
        ? 'EVIDENCE_AMOUNT_MISMATCH' : item.reason_code}`)).size,
  }));
}
