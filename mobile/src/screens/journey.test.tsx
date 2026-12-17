import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';

import { addRecord, type RecordDetails } from '@/db/records';
import { migrate } from '@/db/schema';
import { I18nProvider } from '@/i18n';
import { emptyProfile, updateProfile, useProfile } from '@/profile/profile';
import { openTestDatabase } from '@/testing/node-database';
import { monthBefore, monthOf, toDay } from '@/utils/dates';

import { Activity } from './activity';
import { Home } from './home';
import { Insights } from './insights';
import { ProfileHome } from './profile';
import { Setup } from './setup';

jest.useFakeTimers();

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
let mockParams: Record<string, string> = {};
let mockDb: SQLiteDatabase;

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => jest.requireActual('node:crypto').randomBytes(n),
}));

const today = toDay(new Date());

beforeEach(async () => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockParams = {};
  updateProfile(emptyProfile);
  mockDb = openTestDatabase();
  await migrate(mockDb);
});

const open = (element: ReactElement, params: Record<string, string> = {}) => {
  mockParams = params;
  return render(<I18nProvider initial="en">{element}</I18nProvider>);
};
const press = async (name: string | RegExp, role: 'button' | 'radio' | 'checkbox' = 'button') =>
  userEvent.setup().press(await screen.findByRole(role, { name }));

const add = (id: string, change: Partial<RecordDetails> = {}) =>
  addRecord(mockDb, {
    id,
    direction: 'IN',
    details: {
      amountPaise: 50000,
      occurredOn: today,
      description: 'Blouse stitching',
      paymentMethod: 'CASH',
      category: 'WORK_INCOME',
      customerName: 'Lakshmi',
      customerPhone: null,
      ...change,
    },
  });

/** Opens the step that the last push or replace went to. */
async function follow(view: { unmount: () => Promise<void> | void }, how: 'push' | 'replace') {
  const target = mockRouter[how].mock.lastCall![0];
  await view.unmount();
  return open(<Setup />, target.params);
}

test('a new worker can go through every step of setup, and the answers are kept', async () => {
  const user = userEvent.setup();
  let view = await open(<Setup />);
  await press('Get started');
  view = await follow(view, 'push');
  await press('Next');
  view = await follow(view, 'push');
  expect(screen.getByText('Your work deserves financial recognition')).toBeOnTheScreen();
  await press('Continue without an account');
  view = await follow(view, 'push');

  await user.type(screen.getByLabelText('Your name'), 'Meena');
  await user.type(screen.getByLabelText('State'), 'tamil');
  await press('Tamil Nadu');
  await press('Next');
  view = await follow(view, 'push');
  await press('Tailor', 'checkbox');
  await press('Dairy worker', 'checkbox');
  await press('Next');
  view = await follow(view, 'push');
  for (const answer of ['5 to 10 years', 'At home', 'Some seasons', 'Every week', 'Yes']) {
    await press(answer, 'radio');
  }
  await press('Next');
  view = await follow(view, 'push');
  await press('Cash', 'checkbox');
  await press('Next');
  view = await follow(view, 'push');
  await press('I understand');
  view = await follow(view, 'push');
  await press('Go to Home');

  expect(useProfile.getState()).toMatchObject({
    welcomed: true,
    name: 'Meena',
    state: 'Tamil Nadu',
    occupations: ['TAILOR', 'DAIRY'],
    earnings: 'SEASONAL',
    incomeSources: ['CASH'],
  });
  await view.unmount();
  await open(<ProfileHome />);
  expect(screen.getByText('Your profile is complete')).toBeOnTheScreen();
});

test('a step with something missing says so and does not move on', async () => {
  await open(<Setup />, { step: 'details' });
  await press('Next');
  expect(screen.getByText('Enter your name')).toBeOnTheScreen();
  expect(screen.getByText('Choose your state from the list')).toBeOnTheScreen();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

test('setup can be left at any step, and Home continues from the first missing part', async () => {
  updateProfile({ name: 'Meena', state: 'Tamil Nadu' });
  const setup = await open(<Setup />, { step: 'occupation' });
  await press('Do this later');
  expect(useProfile.getState().welcomed).toBe(true);
  await setup.unmount();

  await open(<Home />);
  expect(await screen.findByText('Hello, Meena 👋')).toBeOnTheScreen();
  expect(screen.getByText('Profile 20% complete')).toBeOnTheScreen();
  await press('Continue setup');
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/setup/[step]',
    params: { step: 'occupation' },
  });
});

test('after filling one missing part, the next missing part opens', async () => {
  updateProfile({ welcomed: true, name: 'Meena', state: 'Kerala' });
  await open(<Setup />, { step: 'occupation' });
  await press('Tutor', 'checkbox');
  await press('Save');
  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: '/setup/[step]',
    params: { step: 'work' },
  });
});

test('leaving an optional step empty goes back instead of opening the same step again', async () => {
  updateProfile({ welcomed: true, name: 'Meena', state: 'Kerala', occupations: ['TUTOR'] });
  await open(<Setup />, { step: 'work' });
  await press('Save');
  expect(mockRouter.back).toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

test('changing one answer from Profile goes straight back', async () => {
  updateProfile({ welcomed: true });
  const view = await open(<ProfileHome />);
  await press(/^How do you receive money/);
  await follow(view, 'push');
  await press('UPI', 'checkbox');
  await press('Save');
  expect(mockRouter.back).toHaveBeenCalled();
});

test('a setup deep link without back history returns to Home after saving', async () => {
  mockRouter.canGoBack.mockReturnValue(false);
  updateProfile({ welcomed: true, name: 'Meena', state: 'Kerala', occupations: ['TUTOR'] });
  await open(<Setup />, { step: 'work' });
  await press('Save');
  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
});

test('a new worker sees the first step, not empty totals or charts', async () => {
  await open(<Home />);
  expect(await screen.findByRole('button', { name: 'Write down cash' })).toBeOnTheScreen();
  expect(screen.queryByText('Earned this month')).toBeNull();
  expect(screen.queryByText('Income, last 6 months')).toBeNull();
  await press('Write down cash');
  expect(mockRouter.push).toHaveBeenLastCalledWith({
    pathname: '/add/cash',
    params: { direction: 'IN' },
  });
});

test('Home keeps money received apart from money earned, and points at the unproven record', async () => {
  await add('work');
  await add('loan', { category: 'LOAN_RECEIVED', amountPaise: 200000, description: 'Loan' });
  await open(<Home />);
  expect(await screen.findByText('All money received')).toBeOnTheScreen();
  expect(screen.getByText('₹2,500')).toBeOnTheScreen();
  expect(screen.getByText(/Only you have confirmed this record/)).toBeOnTheScreen();
  expect(screen.getByText('Income, last 6 months')).toBeOnTheScreen();
});

test('Activity finds, filters and can show everything again', async () => {
  const user = userEvent.setup();
  await add('cash');
  await add('upi', { description: 'Saree fall', paymentMethod: 'UPI', customerName: 'Priya' });
  await open(<Activity />);
  expect(await screen.findByRole('button', { name: /^Blouse/ })).toBeOnTheScreen();

  await press('UPI', 'radio');
  expect(screen.queryByRole('button', { name: /^Blouse/ })).toBeNull();
  expect(screen.getByRole('button', { name: /^Saree/ })).toBeOnTheScreen();

  await user.type(screen.getByLabelText('Search work, customer or amount'), 'zzz');
  expect(screen.getByText('No records match.')).toBeOnTheScreen();
  await press('Show everything');
  expect(screen.getByRole('button', { name: /^Blouse/ })).toBeOnTheScreen();
});

test('Insights shows real months and refuses to guess a forecast from little data', async () => {
  await add('now');
  await add('before', { occurredOn: `${monthBefore(monthOf(today), 1)}-10`, amountPaise: 30000 });
  await open(<Insights />);
  await press('Trends', 'radio');
  expect(await screen.findByText('Average per earning day')).toBeOnTheScreen();
  await press('Forecast', 'radio');
  expect(
    screen.getByText(/Not enough data to generate a reliable forecast.*You have 1\./)
  ).toBeOnTheScreen();
});
