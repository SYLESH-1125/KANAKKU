import { render, screen, userEvent } from '@testing-library/react-native';

import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';
import { Stage2Inbox } from './index';

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  router: { push: jest.fn() },
}));
jest.mock('../whatsapp-drafts-section', () => ({ WhatsAppDraftsSection: () => null }));
jest.mock('@/components/screen', () => ({
  StackScreen: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('@/api/stage2', () => ({
  getStage2Inbox: jest.fn(async () => [
    { id: 'optional', reason_code: 'PAYMENT_SUPPORT_MISSING', related_type: 'PAYMENT_CLAIM',
      related_id: 'payment-1', related_version: 1, created_at: '2026-01-01T00:00:00Z',
      explanation: 'Optional supporting information.', work_event_id: 'work-1' },
    { id: 'mismatch', reason_code: 'EVIDENCE_AMOUNT_MISMATCH', related_type: 'PAYMENT_CLAIM',
      related_id: 'payment-2', related_version: 1, created_at: '2026-01-02T00:00:00Z',
      explanation: 'The amounts differ.', work_event_id: 'work-2', status: 'IN_PROGRESS' },
  ]),
  respondToInboxAction: jest.fn(),
}));

test('Inbox hides optional evidence prompts and only expands relevant actions on request', async () => {
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000001' } });
  const user = userEvent.setup();
  await render(<Stage2Inbox />, { wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider> });
  expect(await screen.findByText('The amounts differ.')).toBeOnTheScreen();
  expect(screen.queryByText('Optional supporting information.')).toBeNull();
  expect(screen.queryByText('Keep my recorded statement')).toBeNull();
  expect(screen.queryByText('Inspect affected transaction')).toBeNull();
  await user.press(screen.getByRole('button', { name: 'Review These amounts are different' }));
  expect(screen.getByText('Inspect affected transaction')).toBeOnTheScreen();
  expect(screen.getByText('Response recorded · still needs review')).toBeOnTheScreen();
  expect(screen.queryByText('I will add evidence')).toBeNull();
  expect(screen.queryByText('I need to correct this')).toBeNull();
  expect(screen.queryByText('I need help')).toBeNull();
});
