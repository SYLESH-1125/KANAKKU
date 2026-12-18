import { act, render, screen, userEvent } from '@testing-library/react-native';

import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';
import { WhatsAppDraftsSection } from './whatsapp-drafts-section';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

test('Home shows only the authenticated worker’s pending WhatsApp draft and opens review', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'http://server.test';
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000001' } });
  globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => [{
    id: 'draft-1', status: 'OPEN', source: 'WHATSAPP', receivedAt: new Date().toISOString(),
    amountPaise: 50000, customerName: 'Lakshmi', description: 'Blouse stitching',
    paymentMethod: 'CASH', direction: 'IN', category: 'WORK_INCOME',
    occurredOn: null, suggestedOccupationCode: 'TAILOR', missingFields: [], hasReceipt: false,
  }] })) as unknown as typeof fetch;
  const user = userEvent.setup();
  await render(<WhatsAppDraftsSection />, {
    wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider>,
  });
  expect(await screen.findByText('Drafts awaiting review · 1')).toBeOnTheScreen();
  expect(screen.getByText('Lakshmi')).toBeOnTheScreen();
  await user.press(screen.getByRole('button', { name: /Review WhatsApp draft/ }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/whatsapp-drafts/[id]', params: { id: 'draft-1' } });
});

test('a missing server route is shown as unavailable, never an empty draft list', async () => {
  const intervals = jest.spyOn(globalThis, 'setInterval');
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000001' } });
  globalThis.fetch = jest.fn(async () => ({ ok: false, status: 404,
    json: async () => ({ detail: 'Not Found' }) })) as unknown as typeof fetch;
  await render(<WhatsAppDraftsSection all />, {
    wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider>,
  });
  expect(await screen.findByText(/This server cannot load WhatsApp drafts yet/)).toBeOnTheScreen();
  expect(screen.queryByText(/No WhatsApp drafts are waiting/)).toBeNull();
  const poll = intervals.mock.calls.find((call) => call[1] === 8000)?.[0] as () => void;
  await act(async () => { poll(); poll(); });
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Refresh drafts' }));
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  intervals.mockRestore();
});

test('confirmed WhatsApp entries remain discoverable as saved and open their work', async () => {
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000001' } });
  globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => [{
    id: 'saved-1', status: 'SAVED', customerName: 'Test customer', amountPaise: 50000,
    workEventId: 'existing-work', receivedAt: new Date().toISOString(), missingFields: [],
  }] })) as unknown as typeof fetch;
  await render(<WhatsAppDraftsSection all />, {
    wrapper: ({ children }) => <I18nProvider initial="en">{children}</I18nProvider>,
  });
  expect(await screen.findByText('Recently saved from WhatsApp')).toBeOnTheScreen();
  expect(screen.getByText('Drafts awaiting review · 0')).toBeOnTheScreen();
  await userEvent.setup().press(screen.getByRole('button', { name: /View saved WhatsApp entry/ }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/work/[id]', params: { id: 'existing-work' } });
});
