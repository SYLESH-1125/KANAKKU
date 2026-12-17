import { render, userEvent, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import { useSession } from '@/account/session';
import { attachEvidence } from '@/api/stage1';
import { I18nProvider } from '@/i18n';

import { Stage2EvidenceScreen } from './stage2-evidence';

jest.mock('@/api/stage1', () => ({ attachEvidence: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ workId: 'work-1', claimId: 'payment-1', claimVersion: '2' }),
  router: { replace: jest.fn(), back: jest.fn() },
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));

test('attaches receipt to the saved payment version without creating another payment', async () => {
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000000' } });
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({ canceled: false,
    assets: [{ uri: 'file:///demo.png', fileName: 'demo.png', mimeType: 'image/png' }] });
  (attachEvidence as jest.Mock).mockResolvedValue({ evidenceId: 'evidence-1' });
  const view = await render(<Stage2EvidenceScreen />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
  await userEvent.setup().press(view.getByRole('button', { name: 'Choose receipt image' }));
  await waitFor(() => expect(attachEvidence).toHaveBeenCalledWith(
    'worker-token', 'payment-1', 'file:///demo.png', 'demo.png', 'image/png', 'PAYMENT_CLAIM', 2));
  expect(view.getByText('Evidence saved. Stage 2 will reassess the linked record.')).toBeOnTheScreen();
});
