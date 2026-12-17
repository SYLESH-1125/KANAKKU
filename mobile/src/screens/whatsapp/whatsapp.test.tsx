import { render, screen, userEvent } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';

import { WhatsAppScreen } from '.';

jest.useFakeTimers();
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));

type Call = { path: string; method: string; body: unknown };
let calls: Call[] = [];
let linked = false;

beforeEach(() => {
  calls = [];
  linked = false;
  process.env.EXPO_PUBLIC_API_URL = 'http://server.test';
  useSession.setState({ session: { token: 't', workerId: 'w', phone: '+919876543210' } });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  globalThis.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace('http://server.test/api/v1', '');
    const method = init.method ?? 'GET';
    calls.push({ path, method, body: init.body ? JSON.parse(String(init.body)) : null });
    const body =
      method === 'POST'
        ? { code: '482913', expiresInSeconds: 600, number: '919000000000' }
        : { available: true, linked, number: '919000000000' };
    return { ok: true, status: method === 'DELETE' ? 204 : 200, json: async () => body };
  }) as unknown as typeof fetch;
});

const open = () =>
  render(<WhatsAppScreen />, {
    wrapper: ({ children }) => <I18nProvider initial="ta">{children}</I18nProvider>,
  });

test('a code is sent from WhatsApp with the code already typed in', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(await screen.findByRole('button', { name: 'குறியீடு பெறுக' }));

  expect(await screen.findByText('482913')).toBeOnTheScreen();
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({ language: 'ta' });

  await user.press(screen.getByRole('button', { name: /குறியீட்டை WhatsApp-இல் அனுப்பு/ }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://wa.me/919000000000?text=LINK%20482913');

  await user.press(screen.getByRole('button', { name: 'அனுப்பிவிட்டேன்' }));
  expect(await screen.findByText(/இன்னும் இணைக்கப்படவில்லை/)).toBeOnTheScreen();

  linked = true;
  await user.press(screen.getByRole('button', { name: 'அனுப்பிவிட்டேன்' }));
  expect(await screen.findByText('உங்கள் WhatsApp இணைக்கப்பட்டது')).toBeOnTheScreen();
});

test('a linked number can be unlinked', async () => {
  linked = true;
  const user = userEvent.setup();
  await open();
  linked = false;
  await user.press(await screen.findByRole('button', { name: 'WhatsApp இணைப்பை நீக்கு' }));
  expect(await screen.findByRole('button', { name: 'குறியீடு பெறுக' })).toBeOnTheScreen();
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
  expect(screen.queryByRole('button', { name: 'குறியீடு பெறுக' })).not.toBeOnTheScreen();
});
