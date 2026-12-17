import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { getRecord, listRecords, monthSummary } from '@/db/records';
import { migrate } from '@/db/schema';
import { I18nProvider } from '@/i18n';
import { openTestDatabase } from '@/testing/node-database';
import { toDay } from '@/utils/dates';
import { saveSetting } from '@/utils/settings';

import { Acknowledge } from './acknowledge';
import { Activity } from './activity';
import { AddCash } from './add/cash';
import { Home } from './home';
import { Transaction } from './transaction';
import { CorrectTransaction } from './transaction/correct';

jest.useFakeTimers();

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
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
}));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  // The guided steps have their own tests.
  saveSetting('entryStyle', 'ONE_PAGE');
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

const press = async (name: string) =>
  userEvent.setup().press(await screen.findByRole('button', { name }));

/** Meena adds ₹500 for a blouse Lakshmi paid for in cash. */
async function addBlouse(): Promise<string> {
  const user = userEvent.setup();
  const view = await open(<AddCash />, { direction: 'IN' });
  await user.type(await screen.findByLabelText('Amount'), '500');
  await user.type(screen.getByLabelText('What work did you do?'), 'Blouse stitching');
  await user.type(screen.getByLabelText("Customer's name (if you know it)"), 'Lakshmi');
  await press('Save');
  await view.unmount();
  return (await listRecords(mockDb))[0].id;
}

/** The customer types what they paid, or says they have not paid. */
async function customerSays(id: string, paid: string | null) {
  const user = userEvent.setup();
  const view = await open(<Acknowledge />, { id });
  const yes = await screen.findAllByRole('radio', { name: 'Yes' });
  await user.press(yes[0]);
  await user.press(yes[1]);
  if (paid) {
    await user.press(yes[2]);
    await user.type(await screen.findByLabelText('How much did you pay?'), paid);
  } else {
    await user.press(screen.getAllByRole('radio', { name: 'No' })[2]);
  }
  await press('Confirm my answers');
  await screen.findByText('Thank you');
  await view.unmount();
}

test('Meena records a cash order, the customer agrees, and it counts as stronger income', async () => {
  const id = await addBlouse();
  expect(await getRecord(mockDb, id)).toMatchObject({
    amountPaise: 50000,
    customerName: 'Lakshmi',
    paymentMethod: 'CASH',
    category: 'WORK_INCOME',
    occurredOn: toDay(new Date()),
    evidenceStatus: 'WORKER_DECLARED',
  });

  await customerSays(id, '500');

  const details = await open(<Transaction />, { id });
  expect(await screen.findByText(/does not prove the payment/)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Ask the customer to confirm' })).toBeNull();
  await details.unmount();

  const timeline = await open(<Activity />);
  expect(
    await screen.findByRole('button', {
      name: 'Blouse stitching. +₹500. Customer agreed. Cash, Lakshmi, Typed in by the worker',
    })
  ).toBeOnTheScreen();
  await timeline.unmount();

  await open(<Home />);
  expect((await screen.findAllByText('₹500')).length).toBeGreaterThan(0);
});

test('a customer who says no keeps the money out of income and Meena is told why', async () => {
  const id = await addBlouse();
  await customerSays(id, null);

  await open(<Transaction />, { id });
  expect(await screen.findByText(/not counted as income until they agree/)).toBeOnTheScreen();
  expect((await monthSummary(mockDb, toDay(new Date()).slice(0, 7))).workIncome).toBe(0);
});

test('changing the amount after a yes explains that the yes no longer covers it', async () => {
  const id = await addBlouse();
  await customerSays(id, '500');

  const user = userEvent.setup();
  const correction = await open(<CorrectTransaction />, { id });
  const amount = await screen.findByLabelText('Amount');
  await user.clear(amount);
  await user.type(amount, '900');
  await press('Save correction');
  await correction.unmount();

  await open(<Transaction />, { id });
  expect(await screen.findByText(/their yes no longer covers this record/)).toBeOnTheScreen();
  expect(screen.getByText('What changed')).toBeOnTheScreen();
});

test('a mistaken record can be left out of the totals and brought back', async () => {
  const id = await addBlouse();
  await open(<Transaction />, { id });

  await press('Do not count this record');
  await press('Count this record again');

  expect(await screen.findByText('Counted again')).toBeOnTheScreen();
  expect((await getRecord(mockDb, id))?.cancelled).toBe(false);
});

test('an incomplete entry is not saved and says what is missing', async () => {
  await open(<AddCash />, { direction: 'IN' });
  await press('Save');
  expect(screen.getByText(/Enter an amount/)).toBeOnTheScreen();
  expect(screen.getByText(/Write a few words/)).toBeOnTheScreen();
  expect(screen.getByText(/Something is missing/)).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toEqual([]);
});

test('a failed save keeps what was typed and says it was not saved', async () => {
  const user = userEvent.setup();
  await open(<AddCash />, { direction: 'OUT' });
  await user.type(await screen.findByLabelText('Amount'), '45');
  await user.type(screen.getByLabelText('What was it for?'), 'Thread');
  mockDb.withTransactionAsync = () => Promise.reject(new Error('disk full'));

  await press('Save');

  expect(await screen.findByText('This was not saved. Try again.')).toBeOnTheScreen();
  expect(screen.getByLabelText('What was it for?')).toHaveDisplayValue('Thread');
});
