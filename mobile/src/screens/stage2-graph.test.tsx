import { act, render, userEvent, waitFor } from '@testing-library/react-native';

import { createPaymentConfirmationLink } from '@/api/stage1';
import { getHouseholdTrustGraph, getTrustGraph, getTrustGraphWork, getWorkerTrustGraph } from '@/api/stage2';
import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';

import { TrustGraphScreen } from './stage2-graph';
import { nodeCaption } from './trust-graph-canvas';
let mockRouteParams: { workId?: string } = {};

jest.mock('@/api/stage2', () => ({
  getTrustGraphWork: jest.fn(),
  getTrustGraph: jest.fn(),
  getWorkerTrustGraph: jest.fn(),
  getHouseholdTrustGraph: jest.fn(),
}));
jest.mock('@/api/stage1', () => ({ createPaymentConfirmationLink: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => mockRouteParams,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));

const workId = 'work-1';
const work = {
  work_event_id: workId, occupation: 'TAILOR', work_date: '2026-12-18',
  work_value_paise: 150000, reported_received_paise: 90000, outstanding_paise: 60000,
  assessment_status: 'ASSESSED_WITH_LIMITATIONS', aggregate_version: 1,
};
const graph = {
  schema_version: 1, work_event_id: workId, aggregate_version: 1,
  assessment_status: 'ASSESSED_WITH_LIMITATIONS',
  nodes: [
    { id: workId, type: 'WORK_EVENT', label: 'TAILOR activity', detail: 'Work value: 150000 paise', status: 'UNKNOWN' },
    { id: 'pay-1', type: 'PAYMENT_CLAIM', label: 'Reported payment · 90000 paise', detail: 'CASH · REPORTED_RECEIVED', status: 'REPORTED_RECEIVED' },
  ],
  edges: [{ from_id: workId, relationship: 'ALLOCATED_PAYMENT', to_id: 'pay-1', status: 'STAGE1_CLAIM', explanation: 'This worker-reported payment is allocated to the work record.' }],
  activity: [{ at: '2026-12-18T09:00:00Z', kind: 'PAYMENT_REPORTED', record_id: 'pay-1', detail: 'Worker reported 900 INR via CASH' }],
  limitations: ['Worker statements are not independently issuer-verified.'],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = {};
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000000' } });
  (getTrustGraphWork as jest.Mock).mockResolvedValue([work]);
  (getTrustGraph as jest.Mock).mockResolvedValue(graph);
  (getWorkerTrustGraph as jest.Mock).mockResolvedValue({ ...graph, assessment_status: 'WORKER_SCOPE' });
  (getHouseholdTrustGraph as jest.Mock).mockResolvedValue({ ...graph, assessment_status: 'HOUSEHOLD_DECLARATION' });
  (createPaymentConfirmationLink as jest.Mock).mockResolvedValue({ path: '/c/claim/demo-token', expiresAt: '2026-12-21T09:00:00Z' });
});

test('a requested transaction never silently falls back to the first listed record', async () => {
  mockRouteParams = { workId: 'different-work' };
  (getTrustGraph as jest.Mock).mockRejectedValue(new Error('Assessment unavailable'));
  const view = await render(<TrustGraphScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(getTrustGraph).toHaveBeenCalledWith('worker-token', 'different-work'));
  await waitFor(() => expect(view.getByText(/selected graph is unavailable/)).toBeOnTheScreen());
  expect(getTrustGraph).not.toHaveBeenCalledWith('worker-token', workId);
  expect(view.queryByText('Saved record map · version 1')).toBeNull();
});

test('late income graph cannot overwrite the more recently selected household graph', async () => {
  let finishIncome: ((value: typeof graph) => void) | undefined;
  (getWorkerTrustGraph as jest.Mock).mockImplementation(() => new Promise((resolve) => { finishIncome = resolve; }));
  (getHouseholdTrustGraph as jest.Mock).mockResolvedValue({ ...graph, aggregate_version: 9, assessment_status: 'HOUSEHOLD_DECLARATION' });
  const view = await render(<TrustGraphScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(view.getByText('Saved record map · version 1')).toBeOnTheScreen());
  await userEvent.setup().press(view.getByRole('button', { name: 'My income' }));
  await userEvent.setup().press(view.getByRole('button', { name: 'Household' }));
  await waitFor(() => expect(view.getByText('Saved record map · version 9')).toBeOnTheScreen());
  await act(async () => { finishIncome?.({ ...graph, aggregate_version: 4 }); });
  expect(view.getByText('Saved record map · version 9')).toBeOnTheScreen();
});

test('loads persisted worker graph and displays the selected node relationships', async () => {
  expect(nodeCaption(graph.nodes[1])).toBe('Reported ₹900');
  const view = await render(<TrustGraphScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(view.getByText('Saved record map · version 1')).toBeOnTheScreen());
  expect(view.getByText('This worker-reported payment is allocated to the work record.')).toBeOnTheScreen();
  expect(view.getByText('Worker reported 900 INR via CASH')).toBeOnTheScreen();
  await userEvent.setup().press(view.getByRole('button', { name: 'Choose transaction' }));
  await userEvent.setup().press(view.getByRole('button', { name: 'pending' }));
  expect(view.getByText(/pending ₹600/)).toBeOnTheScreen();
  await userEvent.setup().press(view.getByRole('button', { name: /Inspect Reported payment Reported payment/ }));
  await waitFor(() => expect(view.getByText('CASH · REPORTED_RECEIVED')).toBeOnTheScreen());
  await userEvent.setup().press(view.getByRole('button', { name: 'Request response about this payment' }));
  await waitFor(() => expect(createPaymentConfirmationLink).toHaveBeenCalledWith('worker-token', workId, 'pay-1', 'en'));
  expect(getTrustGraph).toHaveBeenCalledWith('worker-token', workId);
  await userEvent.setup().press(view.getByRole('button', { name: 'My income' }));
  await waitFor(() => expect(getWorkerTrustGraph).toHaveBeenCalledWith('worker-token'));
  await userEvent.setup().press(view.getByRole('button', { name: 'Household' }));
  await waitFor(() => expect(getHouseholdTrustGraph).toHaveBeenCalledWith('worker-token'));
});

test('late graph response from another worker cannot appear after switching accounts', async () => {
  let finishOld: ((rows: typeof work[]) => void) | undefined;
  (getTrustGraphWork as jest.Mock).mockImplementation((token: string) => token === 'worker-token'
    ? new Promise((resolve) => { finishOld = resolve; })
    : Promise.resolve([]));
  const view = await render(<TrustGraphScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(finishOld).toBeDefined());
  await act(async () => {
    useSession.setState({ session: { token: 'second-token', workerId: 'worker-2', phone: '+919000000002' } });
  });
  await waitFor(() => expect(getTrustGraphWork).toHaveBeenCalledWith('second-token'));
  await act(async () => { finishOld?.([work]); });
  expect(view.queryByText('Saved record map · version 1')).toBeNull();
  expect(view.queryByRole('button', { name: 'Choose transaction' })).toBeNull();
});
