import { render, screen, userEvent } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { listRecords } from '@/db/records';
import { migrate } from '@/db/schema';
import { I18nProvider } from '@/i18n';
import { addFamily, forgetFamily } from '@/profile/family';
import { openTestDatabase } from '@/testing/node-database';

import { AddMessage } from '.';
import { buildTimeline } from './timeline';

jest.useFakeTimers({ now: new Date('2026-12-15T12:00:00+05:30') });

let mockDb: SQLiteDatabase;
jest.mock('expo-router', () => ({
  useNavigation: () => ({ getState: () => null, dispatch: jest.fn() }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({
  useHeaderHeight: () => 64,
  CommonActions: { reset: jest.fn() },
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

/** Six messages from one bank, as a worker might paste them. */
const BANK = `Your a/c no. XXXXX36 is credited by Rs.1500.00 on 2026-12-15 12:04:13.968  from SYLESH  P-sylesh1125-1@okaxis(UPI Ref no 634998496985)- IOB

Your a/c XXXXX36 debited for payee Ms Camlin  for Rs. 2000.00 on 2026-12-13, ref 634716277614.If not you, report to your bank immediately-IOB.

Your a/c XXXXX36 debited for payee SYLESH  P for Rs. 2500.00 on 2026-12-12, ref 671293854461.If not you, report to your bank immediately-IOB.

Your a/c XXXXX36 debited for payee meghalenin for Rs. 5000.00 on 2026-12-03, ref 633781520209.If not you, report to your bank immediately-IOB.

Your a/c XXXXX36 debited for payee Prasath  . for Rs. 10000.00 on 2026-11-18, ref 668803937444.If not you, report to your bank immediately-IOB.

Rs.100000.00 Credited to SB-xxx4336 AcBal:100577.29 CLRBal: 100577.29 [UPI/667149 ] THANGACHIMADAM on 01-11-2026 13:57:29.IOB.

Your OTP is 123456. Do not share it.`;

beforeEach(async () => {
  forgetFamily();
  mockDb = openTestDatabase();
  await migrate(mockDb);
});

test('pasted bank messages become a timeline, newest day first, with what came in and went out', () => {
  addFamily('Sylesh', '');
  const timeline = buildTimeline(BANK, [], [{ id: 'f', name: 'Sylesh', phone: '' }], '2026-12-15');
  expect(timeline.days.map(({ day }) => day)).toEqual([
    '2026-12-15',
    '2026-12-13',
    '2026-12-12',
    '2026-12-03',
    '2026-11-18',
    '2026-11-01',
  ]);
  expect(timeline.inPaise).toBe(10_150_000);
  expect(timeline.outPaise).toBe(1_950_000);
  expect(timeline.waiting).toBe(6);
  expect(timeline.unreadable).toBe(1);
  // Money with the worker's family is marked, so it is not taken for earnings.
  expect(timeline.days[0].items[0].relative?.name).toBe('Sylesh');
  // The same message pasted twice shows once.
  expect(buildTimeline(`${BANK}\n\n${BANK}`, [], [], '2026-12-15').waiting).toBe(6);
});

test('each payment is checked and saved by the worker, and then shows as saved', async () => {
  const user = userEvent.setup();
  await render(
    <GestureHandlerRootView>
      <I18nProvider initial="en">
        <AddMessage />
      </I18nProvider>
    </GestureHandlerRootView>
  );
  await user.paste(screen.getByLabelText('The message'), BANK);
  await user.press(screen.getByRole('button', { name: 'Read the message' }));

  expect(
    await screen.findByText('6 payments found: ₹1,01,500 came in, ₹19,500 went out.')
  ).toBeOnTheScreen();
  expect(screen.getByText(/6 not in your records yet/)).toBeOnTheScreen();
  expect(screen.getByText(/did not say how much money moved: 1/)).toBeOnTheScreen();
  expect(await listRecords(mockDb)).toEqual([]);

  await user.press(screen.getByRole('button', { name: /SYLESH P\. \+₹1,500/ }));
  expect(await screen.findByLabelText('Amount')).toHaveDisplayValue('1500');
  await user.type(screen.getByLabelText('What work did you do?'), 'Blouse');
  await user.press(screen.getByRole('radio', { name: 'Earned from work' }));
  await user.press(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText(/5 not in your records yet/)).toBeOnTheScreen();
  expect(
    screen.getByRole('button', { name: /SYLESH P\. \+₹1,500\. Already in your records/ })
  ).toBeOnTheScreen();
  const [record] = await listRecords(mockDb);
  expect(record).toMatchObject({
    amountPaise: 150_000,
    occurredOn: '2026-12-15',
    paymentMethod: 'UPI',
    customerName: 'SYLESH P',
    evidenceStatus: 'WORKER_DECLARED',
  });
});
