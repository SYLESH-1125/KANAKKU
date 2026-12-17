import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';
import { Share } from 'react-native';

import { addDue, listDues } from '@/db/dues';
import { addRecord, listRecords, type RecordDetails } from '@/db/records';
import { migrate } from '@/db/schema';
import { I18nProvider } from '@/i18n';
import { findQuestion } from '@/money-facts/questions';
import { openTestDatabase } from '@/testing/node-database';
import { monthBefore, monthOf, toDay } from '@/utils/dates';

import { AskScreen } from './ask';
import { ChecksScreen } from './checks';
import { AlertsScreen } from './checks/alerts';
import { DuesScreen } from './dues';
import { AddDueScreen } from './dues/add';
import { ForecastScreen } from './forecast';
import { ScoreScreen } from './score';
import { TaxScreen } from './tax';

jest.useFakeTimers();

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
let mockDb: SQLiteDatabase;

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => jest.requireActual('node:crypto').randomBytes(n),
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

const today = toDay(new Date());

beforeEach(async () => {
  jest.clearAllMocks();
  mockDb = openTestDatabase();
  await migrate(mockDb);
});

const open = (element: ReactElement) =>
  render(<I18nProvider initial="en">{element}</I18nProvider>);
const press = async (name: string | RegExp, role: 'button' | 'radio' = 'button') =>
  userEvent.setup().press(await screen.findByRole(role, { name }));

const add = (id: string, change: Partial<RecordDetails> = {}, direction: 'IN' | 'OUT' = 'IN') =>
  addRecord(mockDb, {
    id,
    direction,
    details: {
      amountPaise: 50000,
      occurredOn: today,
      description: 'Blouse stitching',
      paymentMethod: 'CASH',
      category: direction === 'IN' ? 'WORK_INCOME' : 'BUSINESS_EXPENSE',
      customerName: 'Lakshmi',
      customerPhone: null,
      ...change,
    },
  });

/** Three finished months of 10,000 in and 4,000 out. */
async function threeMonths() {
  for (const n of [1, 2, 3]) {
    const occurredOn = `${monthBefore(monthOf(today), n)}-10` as const;
    await add(`in${n}`, { occurredOn, amountPaise: 1000000 });
    await add(`out${n}`, { occurredOn, amountPaise: 400000 }, 'OUT');
  }
}

const owed = {
  id: 'due',
  customerName: 'Priya',
  customerPhone: null,
  description: 'saree fall',
  amountPaise: 50000,
  dueOn: null,
};

test('money to collect becomes income only when it is paid, and a part can be paid', async () => {
  await addDue(mockDb, owed);
  await open(<DuesScreen />);
  expect(await screen.findByText('Priya')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toHaveLength(0);

  const user = userEvent.setup();
  await press('They paid');
  await user.clear(screen.getByLabelText('How much did they pay?'));
  await user.type(screen.getByLabelText('How much did they pay?'), '600');
  await press('Save as income');
  expect(screen.getByText('Enter an amount up to ₹500')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toHaveLength(0);

  await user.clear(screen.getByLabelText('How much did they pay?'));
  await user.type(screen.getByLabelText('How much did they pay?'), '200');
  await press('Save as income');
  expect(await screen.findByText('₹200 already paid')).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toMatchObject([
    { amountPaise: 20000, category: 'WORK_INCOME', customerName: 'Priya' },
  ]);
});

test('a reminder is handed to the phone to send, with the name, amount and work', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({
    action: 'sharedAction',
    activityType: undefined,
  });
  await addDue(mockDb, owed);
  await open(<DuesScreen />);
  await press('Send a reminder');
  expect(share).toHaveBeenCalledWith({
    message: 'Hello Priya, ₹500 is still to be paid for saree fall. Thank you.',
  });
});

test('adding someone who owes money checks the name, amount and work', async () => {
  const user = userEvent.setup();
  await open(<AddDueScreen />);
  await press('Save');
  expect(screen.getByText('Enter their name')).toBeOnTheScreen();
  expect(await listDues(mockDb)).toHaveLength(0);
  await user.type(screen.getByLabelText('Who will pay you?'), 'Priya');
  await user.type(screen.getByLabelText('Amount'), '500');
  await user.type(screen.getByLabelText(/What was it for|What work/), 'Saree fall');
  await press('Save');
  expect(mockRouter.back).toHaveBeenCalled();
  expect(await listDues(mockDb)).toMatchObject([{ customerName: 'Priya', leftPaise: 50000 }]);
});

test('the score is not shown before it can be checked, and every part says what is missing', async () => {
  await open(<ScoreScreen />);
  expect(await screen.findByText('No score yet')).toBeOnTheScreen();
  expect(screen.getAllByText('3 finished months are needed.')).toHaveLength(2);
  expect(screen.getAllByText('Not enough records yet')).toHaveLength(3);
  expect(screen.getByText(/not a credit bureau score.*does not promise a loan/)).toBeOnTheScreen();
});

test('the forecast gives a range, says what it rests on, and changes with the period', async () => {
  await threeMonths();
  await open(<ForecastScreen />);
  expect(await screen.findByText(/average of your last 3 finished months/)).toBeOnTheScreen();
  expect(screen.getByText('About ₹6,000 may be left after expenses.')).toBeOnTheScreen();
  expect(screen.getAllByText(/^₹[\d,]+ to ₹[\d,]+$/)).toHaveLength(2);
  await press('3 months', 'radio');
  expect(screen.getByText('About ₹18,000 may be left after expenses.')).toBeOnTheScreen();
});

test('checking finds repeated and unproven records', async () => {
  await add('one');
  await add('two');
  const view = await open(<ChecksScreen />);
  expect(await screen.findByText('Perhaps saved twice')).toBeOnTheScreen();
  expect(screen.getByText('No proof yet')).toBeOnTheScreen();
  await view.unmount();

  await open(<AlertsScreen />);
  await press(/^Perhaps saved twice: 1/);
  expect(mockRouter.push).toHaveBeenLastCalledWith('/checks');
});

test('questions are answered from the records, and an unknown one is not guessed at', async () => {
  const user = userEvent.setup();
  await add('one');
  await addDue(mockDb, owed);
  await open(<AskScreen />);
  await press('Who owes me money?');
  expect(screen.getByText('Still to be paid to you: ₹500')).toBeOnTheScreen();

  await user.type(screen.getByLabelText('Ask about your money'), 'What is the weather?');
  await press('Send');
  expect(screen.getByText(/I cannot answer that yet/)).toBeOnTheScreen();

  await user.type(screen.getByLabelText('Ask about your money'), 'How is my business this month?');
  await press('Send');
  expect(screen.getByText('Left over')).toBeOnTheScreen();
});

test('typed questions are recognised in all three languages', () => {
  expect(findQuestion('who has to pay me? what is due')).toBe('OWED');
  expect(findQuestion('Next month income?')).toBe('NEXT');
  expect(findQuestion('என் மதிப்பெண் என்ன?')).toBe('SCORE');
  expect(findQuestion('இந்த மாதம் எப்படி?')).toBe('SUMMARY');
  expect(findQuestion('अगले महीने कितनी कमाई?')).toBe('NEXT');
  expect(findQuestion('किससे पैसे लेने हैं?')).toBe('OWED');
  expect(findQuestion('hello')).toBeNull();
});

test('the tax page adds up the year and says it does not file anything', async () => {
  await add('one', { amountPaise: 20000000 });
  await open(<TaxScreen />);
  expect(await screen.findByText('10% of ₹20 lakh')).toBeOnTheScreen();
  expect(screen.getByText(/does not file returns and is not a tax adviser/)).toBeOnTheScreen();
});
