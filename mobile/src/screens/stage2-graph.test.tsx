import { render, userEvent, waitFor } from '@testing-library/react-native';

import { getHouseholdTrustGraph, getTrustGraph, getTrustGraphWork, getWorkerTrustGraph } from '@/api/stage2';
import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';

import { TrustGraphScreen } from './stage2-graph';

jest.mock('@/api/stage2', () => ({
  getTrustGraphWork: jest.fn(),
  getTrustGraph: jest.fn(),
  getWorkerTrustGraph: jest.fn(),
  getHouseholdTrustGraph: jest.fn(),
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
  limitations: ['Worker statements are not independently issuer-verified.'],
};

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000000' } });
  (getTrustGraphWork as jest.Mock).mockResolvedValue([work]);
  (getTrustGraph as jest.Mock).mockResolvedValue(graph);
  (getWorkerTrustGraph as jest.Mock).mockResolvedValue({ ...graph, assessment_status: 'WORKER_SCOPE' });
  (getHouseholdTrustGraph as jest.Mock).mockResolvedValue({ ...graph, assessment_status: 'HOUSEHOLD_DECLARATION' });
});

test('loads persisted worker graph and displays the selected node relationships', async () => {
  const view = await render(<TrustGraphScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await waitFor(() => expect(view.getByText('Saved record map · version 1')).toBeOnTheScreen());
  expect(view.getByText('This worker-reported payment is allocated to the work record.')).toBeOnTheScreen();
  await userEvent.setup().press(view.getByRole('button', { name: 'pending' }));
  expect(view.getByText(/pending ₹600/)).toBeOnTheScreen();
  await userEvent.setup().press(view.getByRole('button', { name: /PAYMENT CLAIM Reported payment/ }));
  await waitFor(() => expect(view.getByText('ID pay-1')).toBeOnTheScreen());
  expect(getTrustGraph).toHaveBeenCalledWith('worker-token', workId);
  await userEvent.setup().press(view.getByRole('button', { name: 'Worker' }));
  await waitFor(() => expect(getWorkerTrustGraph).toHaveBeenCalledWith('worker-token'));
  await userEvent.setup().press(view.getByRole('button', { name: 'Household' }));
  await waitFor(() => expect(getHouseholdTrustGraph).toHaveBeenCalledWith('worker-token'));
});
