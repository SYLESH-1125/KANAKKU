import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import type { ReceiptReading } from '@/api/receipts';
import { addRecord, listRecords } from '@/db/records';
import { migrate } from '@/db/schema';
import { I18nProvider } from '@/i18n';
import { addFamily, forgetFamily } from '@/profile/family';
import { openTestDatabase } from '@/testing/node-database';

import { AddReceipt } from './add/receipt';
import { Home } from './home';
import { startTour } from './tour/state';
import { Transaction } from './transaction';

jest.useFakeTimers();

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
let mockParams: Record<string, string> = {};
let mockDb: SQLiteDatabase;
let mockFile = '';
const mockKept = new Set<string>();

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
  getRandomBytes: (n: number) => jest.requireActual('node:crypto').randomBytes(n),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digest: async (name: string, bytes: Uint8Array) =>
    Uint8Array.from(jest.requireActual('node:crypto').createHash(name).update(bytes).digest())
      .buffer,
}));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///a' }] }),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@/utils/receipt-file', () => ({
  readBytes: async () => Uint8Array.from(Buffer.from(mockFile, 'latin1')),
  keepReceipt: async (name: string) => void mockKept.add(name),
  keptReceipt: async (name: string) => (mockKept.has(name) ? `file:///${name}` : null),
}));
jest.mock('@/api/base-url', () => ({ apiBaseUrl: () => 'http://test' }));

const good: ReceiptReading = {
  amountPaise: 50000,
  paidOn: '2025-12-13',
  reference: '534712345678',
  outcome: 'SUCCESS',
  method: 'UPI',
  received: true,
  payer: 'Lakshmi',
  payee: null,
};

const serverSays = (status: number, body: unknown) => {
  globalThis.fetch = jest.fn(async () => ({
    ok: status === 200,
    status,
    json: async () => body,
  })) as never;
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockFile = '\x89PNG one';
  mockKept.clear();
  forgetFamily();
  mockDb = openTestDatabase();
  await migrate(mockDb);
});

async function open(screenToShow: ReactElement, params: Record<string, string> = {}) {
  mockParams = params;
  return render(
    <GestureHandlerRootView>
      <I18nProvider initial="en">{screenToShow}</I18nProvider>
    </GestureHandlerRootView>
  );
}

const press = async (name: string, role: 'button' | 'radio' = 'button') =>
  userEvent.setup().press(await screen.findByRole(role, { name }));

async function upload() {
  const view = await open(<AddReceipt />);
  await press('Choose a screenshot');
  return view;
}

async function saveAsWork() {
  await userEvent.setup().type(await screen.findByLabelText('What work did you do?'), 'Blouse');
  await press('Earned from work', 'radio');
  await press('Save');
}

test('the tour opens over Home on the first visit, and can be skipped', async () => {
  startTour();
  await open(<Home />);
  expect(await screen.findByText('Welcome to KANAKKU')).toBeOnTheScreen();
  await press('Next');
  expect(await screen.findByText('Start here: scan a receipt')).toBeOnTheScreen();
  await press('Skip');
  expect(screen.queryByText('Start here: scan a receipt')).not.toBeOnTheScreen();
});

test('upload is the first way of adding on Home, before writing cash down by hand', async () => {
  await open(<Home />);
  await screen.findByRole('button', { name: 'Write down cash' });
  const names = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel);
  expect(names.slice(0, 4)).toEqual([
    'Open your profile',
    'Things to look at',
    'Credit ready',
    'Upload payment receipt',
  ]);
  // The other ways of adding belong to the Add tab, so the two screens do not repeat each other.
  expect(screen.queryByRole('button', { name: 'Money came in' })).not.toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Money went out' })).not.toBeOnTheScreen();
});

test('a clear UPI receipt becomes strong income, and the record says how it is proven', async () => {
  serverSays(200, good);
  const view = await upload();
  expect(await screen.findByLabelText('Amount')).toHaveDisplayValue('500');
  expect(screen.getByLabelText("Customer's name (if you know it)")).toHaveDisplayValue('Lakshmi');
  await saveAsWork();
  await view.unmount();

  const [record] = await listRecords(mockDb);
  expect(record).toMatchObject({
    amountPaise: 50000,
    occurredOn: '2025-12-13',
    source: 'RECEIPT',
    evidenceStatus: 'DIGITALLY_RECORDED',
  });
  expect(mockKept.has(record.receiptFile!)).toBe(true);

  await open(<Transaction />, { id: record.id });
  expect(await screen.findByText('534712345678')).toBeOnTheScreen();
  expect(screen.getByText(/the bank itself has not been asked/)).toBeOnTheScreen();
});

test('how it was paid and the day are shown as read from the receipt, and can be changed', async () => {
  serverSays(200, good);
  await upload();
  expect(await screen.findByText('UPI')).toBeOnTheScreen();
  expect(screen.getByText('Saturday, 13 December 2025')).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: 'Cash' })).not.toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: 'Today' })).not.toBeOnTheScreen();

  await press('Change: How was it paid?');
  expect(await screen.findByRole('radio', { name: 'Cash' })).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: 'Today' })).not.toBeOnTheScreen();
});

test('money from someone in the family list is marked as a family transfer, and can be changed', async () => {
  addFamily('Lakshmi', '');
  serverSays(200, good);
  await upload();
  expect(await screen.findByRole('radio', { name: 'Family or friends' })).toBeChecked();
  expect(screen.getByText(/Lakshmi is in your family list/)).toBeOnTheScreen();
  await press('Earned from work', 'radio');
  expect(screen.getByRole('radio', { name: 'Earned from work' })).toBeChecked();
});

test('the kind of money is never assumed: nothing is saved until the worker chooses', async () => {
  serverSays(200, good);
  await upload();
  await userEvent.setup().type(await screen.findByLabelText('What work did you do?'), 'Blouse');
  await press('Save');
  expect(await screen.findByText('Choose what kind of money this is')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toEqual([]);
});

test("a customer's own screenshot asks whose money it was, and names the customer", async () => {
  serverSays(200, { ...good, received: null, payer: 'Lakshmi', payee: 'Meena' });
  await upload();
  expect(await screen.findByText('Did this money come to you?')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Amount')).toBeNull();
  await press('Yes, it came to me', 'radio');
  expect(screen.getByLabelText("Customer's name (if you know it)")).toHaveDisplayValue('Lakshmi');
});

test.each([
  ['FAILED', /payment failed or was returned/],
  ['PENDING', /still pending/],
])('a %s payment is not saved', async (outcome, message) => {
  serverSays(200, { ...good, outcome });
  await upload();
  expect(await screen.findByText(message)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});

test('the same file is recognised without asking the server, and a second picture by its bank number', async () => {
  serverSays(200, good);
  let view = await upload();
  await saveAsWork();
  await view.unmount();

  serverSays(200, good);
  view = await upload();
  expect(await screen.findByText('This payment is already saved')).toBeOnTheScreen();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  await view.unmount();

  mockFile = '\x89PNG cropped';
  await upload();
  expect(await screen.findByText('This payment is already saved')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toHaveLength(1);
});

test('a payment typed in earlier gets the receipt instead of being counted twice', async () => {
  await addRecord(mockDb, {
    id: 'typed',
    direction: 'IN',
    details: {
      amountPaise: 50000,
      occurredOn: '2025-12-13',
      description: 'Blouse',
      paymentMethod: 'UPI',
      category: 'WORK_INCOME',
      customerName: null,
      customerPhone: null,
    },
  });
  serverSays(200, good);
  await upload();
  await press('Yes, add the receipt to it');
  expect(await listRecords(mockDb)).toMatchObject([
    { id: 'typed', evidenceStatus: 'DIGITALLY_RECORDED' },
  ]);
});

test('without internet the chosen receipt can be tried again', async () => {
  globalThis.fetch = jest.fn(async () => Promise.reject(new TypeError('offline'))) as never;
  await upload();
  expect(await screen.findByText(/needs internet/)).toBeOnTheScreen();
  serverSays(200, good);
  await press('Try again');
  expect(await screen.findByText('Check what was read')).toBeOnTheScreen();
});

test('a file that only pretends to be a picture is refused before it is sent', async () => {
  mockFile = '<html>hello</html>';
  serverSays(200, good);
  await upload();
  expect(await screen.findByText(/could not be opened/)).toBeOnTheScreen();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});
