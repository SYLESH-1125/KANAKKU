import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { addRecord, listRecords, type RecordDetails } from '@/db/records';
import { migrate } from '@/db/schema';
import { useDrafts } from '@/drafts/entry-draft';
import { I18nProvider } from '@/i18n';
import { openTestDatabase } from '@/testing/node-database';
import { toDay } from '@/utils/dates';
import { saveSetting } from '@/utils/settings';

import { Acknowledge } from './acknowledge';
import { AddCash } from './add/cash';
import { LaterStep } from './add/steps';
import { EvidenceView } from './transaction/evidence-view';
import { Receipt } from './transaction/receipt-view';
import { Saved } from './transaction/saved';

jest.useFakeTimers();

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
};
/** Receives the screens that replace the entry screens after saving. */
const mockOpened = jest.fn();
let mockParams: Record<string, string> = {};
let mockDb: SQLiteDatabase;

jest.mock('expo-router', () => ({
  useNavigation: () => ({
    getState: () => ({ routes: [{ name: '(tabs)' }, { name: 'add/cash' }] }),
    dispatch: ({ routes }: { routes: object[] }) => mockOpened(routes.slice(1)),
  }),
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-router/react-navigation', () => ({
  useHeaderHeight: () => 64,
  CommonActions: { reset: (state: object) => state },
}));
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
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///bill' }] }),
}));
jest.mock('@/utils/receipt-file', () => ({
  readBytes: async () => Uint8Array.from(Buffer.from('\x89PNG bill', 'latin1')),
  keepReceipt: async () => {},
  keptReceipt: async (name: string) => `file:///${name}`,
}));

beforeEach(async () => {
  jest.clearAllMocks();
  useDrafts.setState({ IN: null, OUT: null });
  saveSetting('entryStyle', 'STEPS');
  mockDb = openTestDatabase();
  await migrate(mockDb);
});

type View = Awaited<ReturnType<typeof render>>;
const open = (element: ReactElement, params: Record<string, string> = {}) => {
  mockParams = params;
  return render(
    <GestureHandlerRootView>
      <I18nProvider initial="en">{element}</I18nProvider>
    </GestureHandlerRootView>
  );
};
const press = async (name: string, role: 'button' | 'radio' = 'button') =>
  userEvent.setup().press(await screen.findByRole(role, { name }));
const type = async (label: string, text: string) =>
  userEvent.setup().type(await screen.findByLabelText(label), text);

async function next(view: View, button = 'Next') {
  await press(button);
  const { params } = mockRouter.push.mock.lastCall![0];
  await view.unmount();
  return open(<LaterStep />, params);
}

async function toReview() {
  let view = await open(<AddCash />, { direction: 'IN' });
  view = await next(view);
  await type('What work did you do?', 'Blouse stitching');
  await press('Tailor', 'radio');
  view = await next(view);
  await type("Customer's name (if you know it)", 'Lakshmi');
  await press('Yes', 'radio');
  view = await next(view);
  await type('Amount', '500');
  await press('Part payment', 'radio');
  return next(view);
}

test('cash income, step by step: saved once, then the customer is asked', async () => {
  await toReview();
  expect(screen.getByText('Step 5 of 5')).toBeOnTheScreen();
  expect(screen.getByText('₹500')).toBeOnTheScreen();
  await press('Confirm and save');

  const [record] = await listRecords(mockDb);
  expect(record).toMatchObject({
    amountPaise: 50000,
    description: 'Blouse stitching',
    workType: 'TAILOR',
    customerName: 'Lakshmi',
    repeatCustomer: true,
    partPayment: true,
    evidenceStatus: 'WORKER_DECLARED',
  });
  expect(mockOpened).toHaveBeenCalledWith([
    { name: 'transaction/[id]/acknowledge', params: { id: record.id, after: 'save' } },
  ]);
  expect(useDrafts.getState().IN).toBeNull();
});

test('UPI income skips the customer and offers the receipt on the first step', async () => {
  let view = await open(<AddCash />, { direction: 'IN' });
  await press('UPI', 'radio');
  expect(screen.getByRole('button', { name: 'Upload payment receipt' })).toBeOnTheScreen();
  view = await next(view);
  await type('What work did you do?', 'Tuition');
  view = await next(view);
  view = await next(view);
  await type('Amount', '1200');
  await next(view);
  await press('Confirm and save');
  expect(mockOpened.mock.lastCall![0][0].name).toBe('transaction/[id]/saved');
});

test('a step with a mistake says so and stays', async () => {
  const view = await open(<AddCash />, { direction: 'IN' });
  await next(view);
  mockRouter.push.mockClear();
  await press('Next');
  expect(screen.getByText('Write a few words about it')).toBeOnTheScreen();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

test('leaving halfway keeps the entry, and it continues at the same step', async () => {
  let view = await open(<AddCash />, { direction: 'IN' });
  view = await next(view);
  await type('What work did you do?', 'Saree fall');
  view = await next(view);
  await view.unmount();

  view = await open(<AddCash />, { direction: 'IN' });
  expect(screen.getByText('You have an unfinished entry')).toBeOnTheScreen();
  expect(screen.getByText('Saree fall')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toEqual([]);
  await press('Continue it');
  expect(mockRouter.push).toHaveBeenLastCalledWith({
    pathname: '/add/steps/[step]',
    params: { step: 'customer', direction: 'IN' },
  });
});

test('starting again clears only the unfinished entry', async () => {
  let view = await open(<AddCash />, { direction: 'IN' });
  view = await next(view);
  await type('What work did you do?', 'Saree fall');
  await view.unmount();
  await open(<AddCash />, { direction: 'IN' });
  await press('Start again');
  expect(screen.getByText('How did you receive the money?')).toBeOnTheScreen();
  expect(useDrafts.getState().IN).toBeNull();
});

test('one answer can be changed from the review without walking the steps again', async () => {
  const view = await toReview();
  await press('Change the amount');
  const { params } = mockRouter.push.mock.lastCall![0];
  expect(params).toEqual({ step: 'payment', direction: 'IN', only: '1' });
  await view.unmount();
  await open(<LaterStep />, params);
  await press('Done');
  expect(mockRouter.back).toHaveBeenCalled();
});

test('an expense with a bill photo', async () => {
  let view = await open(<AddCash />, { direction: 'OUT' });
  view = await next(view);
  await type('Amount', '45.50');
  await type('What was it for?', 'Thread');
  view = await next(view);
  expect(screen.getByRole('button', { name: 'Skip' })).toBeOnTheScreen();
  await press('Choose a photo of the bill');
  await next(view);
  await press('Confirm and save');
  expect(await listRecords(mockDb)).toMatchObject([
    { direction: 'OUT', amountPaise: 4550, billFile: expect.stringMatching(/\.png$/) },
  ]);
});

test('a bill already kept with another record is refused', async () => {
  const view = await open(<LaterStep />, { step: 'bill', direction: 'OUT' });
  await press('Choose a photo of the bill');
  const { bill } = useDrafts.getState().OUT!;
  await addRecord(mockDb, { id: 'old', direction: 'OUT', details, bill });
  useDrafts.setState({ OUT: null });
  await view.unmount();
  await open(<LaterStep />, { step: 'bill', direction: 'OUT' });
  await press('Choose a photo of the bill');
  expect(await screen.findByText(/already kept with another record/)).toBeOnTheScreen();
});

test('the one-page form is remembered for next time', async () => {
  const view = await open(<AddCash />, { direction: 'IN' });
  await press('Write it all on one page');
  await view.unmount();
  await open(<AddCash />, { direction: 'OUT' });
  expect(screen.getByRole('button', { name: 'Save' })).toBeOnTheScreen();
});

const details: RecordDetails = {
  amountPaise: 50000,
  occurredOn: toDay(new Date()),
  description: 'Blouse stitching',
  paymentMethod: 'CASH',
  category: 'WORK_INCOME',
  customerName: 'Lakshmi',
  customerPhone: null,
};

async function customer(work: string, right: string, paid: string, amount?: string) {
  const view = await open(<Acknowledge />, { id: 'a', after: 'save' });
  const answers = [work, right, paid];
  for (const [index, answer] of answers.entries()) {
    const choices = await screen.findAllByRole('radio', { name: answer });
    await userEvent.setup().press(choices[index]);
  }
  if (amount) await type('How much did you pay?', amount);
  await press('Confirm my answers');
  return view;
}

test('the customer answers four questions, and evidence shows each one', async () => {
  await addRecord(mockDb, { id: 'a', direction: 'IN', details });
  const view = await customer('Yes', 'Yes', 'Yes', '300');
  await screen.findByText('Thank you');
  await press('Done');
  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: '/transaction/[id]/saved',
    params: { id: 'a' },
  });
  await view.unmount();

  await open(<EvidenceView />, { id: 'a' });
  expect(await screen.findByText('Something does not match')).toBeOnTheScreen();
  expect(screen.getByText('Amount paid')).toBeOnTheScreen();
  expect(screen.getAllByText('Does not match')).toHaveLength(1);
  expect(screen.getAllByText('Matches')).toHaveLength(3);
});

test('an unanswered question is not taken as a yes', async () => {
  await addRecord(mockDb, { id: 'a', direction: 'IN', details });
  await open(<Acknowledge />, { id: 'a' });
  await press('Confirm my answers');
  expect(screen.getAllByText('Please answer every question')).toHaveLength(3);
  expect((await listRecords(mockDb))[0].evidenceStatus).toBe('WORKER_DECLARED');
});

test('skipping the customer leaves the record as the worker’s own word', async () => {
  await addRecord(mockDb, { id: 'a', direction: 'IN', details });
  await open(<Acknowledge />, { id: 'a', after: 'save' });
  await press('Skip for now');
  expect(mockRouter.replace.mock.lastCall![0].pathname).toBe('/transaction/[id]/saved');
  expect((await listRecords(mockDb))[0].evidenceStatus).toBe('WORKER_DECLARED');
});

test('every button after saving goes somewhere', async () => {
  await addRecord(mockDb, { id: 'a', direction: 'OUT', details });
  const view = await open(<Saved />, { id: 'a' });
  await press('View receipt');
  expect(mockRouter.push.mock.lastCall![0].pathname).toBe('/transaction/[id]/receipt');
  await press('Add another');
  expect(mockRouter.replace).toHaveBeenLastCalledWith({
    pathname: '/add/cash',
    params: { direction: 'OUT' },
  });
  await press('Go to Activity');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/activity');
  await view.unmount();

  await open(<Receipt />, { id: 'a' });
  expect(await screen.findByText(/does not verify that the payment happened/)).toBeOnTheScreen();
});
