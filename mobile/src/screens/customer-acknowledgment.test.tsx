import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';
import { CustomerAcknowledgment } from './customer-acknowledgment';

jest.useFakeTimers();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));

let response = 'NOT_REQUESTED';
let posts = 0;
const onResponse = jest.fn();

beforeEach(() => {
  response = 'NOT_REQUESTED';
  posts = 0;
  onResponse.mockClear();
  process.env.EXPO_PUBLIC_API_URL = 'http://server.test';
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000001' } });
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  globalThis.fetch = jest.fn(async (_url: string, init: RequestInit = {}) => {
    if (init.method === 'POST') {
      posts += 1;
      return { ok: true, status: 201, json: async () => ({
        requestId: 'request-1', path: '/c/claim/private-token', expiresAt: '2099-01-01T00:00:00Z',
      }) };
    }
    return { ok: true, status: 200, json: async () => ({ status: response,
      response: response === 'RESPONDED' ? 'CONFIRMED' : null,
      respondedAt: response === 'RESPONDED' ? '2026-12-18T10:00:00Z' : null,
      expiresAt: response === 'AWAITING_RESPONSE' ? '2099-01-01T00:00:00Z' : null,
    }) };
  }) as unknown as typeof fetch;
});

test('a payment QR is generated once and the customer response appears automatically', async () => {
  const user = userEvent.setup();
  await render(<CustomerAcknowledgment token="worker-token" workId="work-1"
    payment={{ id: 'payment-1', allocated_paise: 40000, method: 'UPI' }}
    language="en" onResponse={onResponse} />, {
    wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider>,
  });
  const generate = await screen.findByRole('button', { name: 'Request confirmation for this payment' });
  await user.press(generate);
  expect(posts).toBe(1);
  expect(await screen.findByText('Waiting for customer response')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Request confirmation for this payment' })).not.toBeOnTheScreen();
  response = 'RESPONDED';
  await act(async () => { jest.advanceTimersByTime(2600); });
  expect(await screen.findByText('Customer confirmed')).toBeOnTheScreen();
  expect(onResponse).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'View in TrustGraph' })).toBeOnTheScreen();
});
