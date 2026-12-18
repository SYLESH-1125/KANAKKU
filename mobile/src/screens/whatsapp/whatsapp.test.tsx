import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';

import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';

import { WhatsAppScreen } from '.';

jest.useFakeTimers();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));

type Call = { path: string; method: string; body: unknown };
let calls: Call[] = [];
let linked = false;
let demoSynthetic = false;
let demoLinkAllowed = false;

beforeEach(() => {
  calls = [];
  linked = false;
  demoSynthetic = false;
  demoLinkAllowed = false;
  process.env.EXPO_PUBLIC_API_URL = 'http://server.test';
  useSession.setState({ session: { token: 't', workerId: 'w', phone: '+919876543210' } });
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  globalThis.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace('http://server.test/api/v1', '');
    const method = init.method ?? 'GET';
    calls.push({ path, method, body: init.body ? JSON.parse(String(init.body)) : null });
    const body =
      method === 'POST'
        ? { code: '482913', expiresInSeconds: 600, number: '919000000000', intendedNumberMasked: '+91••••••3210' }
        : { available: true, linked, demoSynthetic, demoLinkAllowed, number: '919000000000',
            linkedNumberMasked: linked ? '+91••••••3210' : null, pendingNumberMasked: null, expiresAt: null };
    return { ok: true, status: method === 'DELETE' ? 204 : 200, json: async () => body };
  }) as unknown as typeof fetch;
});

const open = () =>
  render(<WhatsAppScreen />, {
    wrapper: ({ children }) => <I18nProvider initial="ta">{children}</I18nProvider>,
  });

test('a code is bound to the registered sender and opens a prefilled WhatsApp message', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(await screen.findByRole('button', { name: 'Get linking code' }));

  expect(await screen.findByText('482913')).toBeOnTheScreen();
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
    language: 'ta', intendedNumber: null, replaceExisting: false, allowSharedDemo: false,
  });

  await user.press(screen.getByRole('button', { name: 'Open WhatsApp with message' }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://wa.me/919000000000?text=LINK%20482913');

  linked = true;
  await user.press(screen.getByRole('button', { name: 'Refresh connection' }));
  expect(await screen.findByText('Connected')).toBeOnTheScreen();
});

test('an alternate number is sent to the backend and shown only masked', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(await screen.findByRole('radio', { name: 'Another number I control' }));
  await user.type(screen.getByLabelText('WhatsApp mobile number'), '9811111111');
  await user.press(screen.getByRole('button', { name: 'Get linking code' }));
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
    language: 'ta', intendedNumber: '+919811111111', replaceExisting: false, allowSharedDemo: false,
  });
  expect(await screen.findByText(/Waiting for your WhatsApp message/)).toBeOnTheScreen();
});

test('shared demo requires development mode before any linking request', async () => {
  demoSynthetic = true;
  await open();
  expect(await screen.findByText('Demo linking unavailable')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Get linking code' })).not.toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Use a private account' })).toBeOnTheScreen();
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});

test('development demo links an alternate number only after a shared-workspace acknowledgment', async () => {
  demoSynthetic = true;
  demoLinkAllowed = true;
  const user = userEvent.setup();
  await open();
  expect(await screen.findByText(/Messages and financial records you confirm here/)).toBeOnTheScreen();
  const getCode = screen.getByRole('button', { name: 'Get linking code' });
  expect(getCode).toBeDisabled();
  await user.press(screen.getByRole('button', { name: 'I understand this demo is shared' }));
  await user.press(screen.getByRole('radio', { name: 'Another number I control' }));
  await user.type(screen.getByLabelText('WhatsApp mobile number'), '9811111111');
  await user.press(getCode);
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
    language: 'ta', intendedNumber: '+919811111111', replaceExisting: false, allowSharedDemo: true,
  });
});

test('linking status refreshes automatically while the code is waiting', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(await screen.findByRole('button', { name: 'Get linking code' }));
  linked = true;
  await act(async () => { jest.advanceTimersByTime(2600); });
  expect(await screen.findByText('Connected')).toBeOnTheScreen();
});

test('a pending linking code is cleared when the authenticated worker changes', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(await screen.findByRole('button', { name: 'Get linking code' }));
  expect(screen.getByText('482913')).toBeOnTheScreen();
  await act(async () => { useSession.setState({ session: { token: 'other', workerId: 'other-worker', phone: '+919876543211' } }); });
  expect(screen.queryByText('482913')).not.toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: 'Get linking code' })).toBeOnTheScreen();
});

test('a linked number can be unlinked', async () => {
  linked = true;
  const user = userEvent.setup();
  await open();
  linked = false;
  await user.press(await screen.findByRole('button', { name: 'WhatsApp இணைப்பை நீக்கு' }));
  expect(await screen.findByRole('button', { name: 'Get linking code' })).toBeOnTheScreen();
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(true);
});

test('says so when the server has no WhatsApp yet', async () => {
  globalThis.fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ available: false, linked: false, number: '' }),
  })) as unknown as typeof fetch;
  await open();
  expect(await screen.findByText(/WhatsApp இன்னும் அமைக்கப்படவில்லை/)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Get linking code' })).not.toBeOnTheScreen();
});
