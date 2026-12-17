import { render, screen, userEvent } from '@testing-library/react-native';

import { I18nProvider } from '@/i18n';

import { Channels } from '.';

jest.useFakeTimers();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));

const reply = (body: object) => ({ ok: true, json: async () => body }) as Response;
const fetchMock = jest.fn<Promise<Response>, [string]>();

beforeEach(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://server.test';
  fetchMock.mockReset().mockResolvedValue(reply({ server: 'ok', database: 'ok' }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

const open = () =>
  render(<Channels />, {
    wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider>,
  });

test('lists only ways that work today', async () => {
  await open();
  expect(screen.getByRole('button', { name: /UPI and bank receipts/ })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /Paste a payment message/ })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /Write down cash/ })).toBeOnTheScreen();
  expect(screen.queryByText('Not available yet')).not.toBeOnTheScreen();
});

test('says when the server is connected', async () => {
  await open();
  expect(await screen.findByText('Connected to the KANAKKU server')).toBeOnTheScreen();
});

test('says when only the database is down', async () => {
  fetchMock.mockResolvedValue(reply({ server: 'ok', database: 'unavailable' }));
  await open();
  expect(await screen.findByText(/database is not answering/)).toBeOnTheScreen();
});

test('can recover after being offline', async () => {
  const user = userEvent.setup();
  fetchMock.mockRejectedValueOnce(new Error('no network'));
  await open();
  expect(await screen.findByText('Cannot reach the server')).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Check again' }));

  expect(await screen.findByText('Connected to the KANAKKU server')).toBeOnTheScreen();
});
