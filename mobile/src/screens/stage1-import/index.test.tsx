import { render, screen, userEvent } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';

import { importCsvHistory } from '@/api/stage1';
import { useSession } from '@/account/session';
import { I18nProvider } from '@/i18n';

import { Stage1CsvImport } from '.';

jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'request-1' }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ text: async () => 'date,description,amount\n2026-12-01,Milk,40' })) }));
jest.mock('@/api/stage1', () => ({ importCsvHistory: jest.fn() }));

const csvResult = {
  importBatchId: 'batch-1', sourceFilename: 'bank.csv', rowCount: 1,
  status: 'NEEDS_REVIEW' as const, observationIds: ['obs-1'],
};

function open() {
  useSession.setState({ session: { token: 'worker-token', workerId: 'worker-1', phone: '+919000000000' } });
  return render(<Stage1CsvImport />, { wrapper: ({ children }) => <I18nProvider>{children}</I18nProvider> });
}

beforeEach(() => {
  jest.clearAllMocks();
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///bank.csv', name: 'bank.csv', mimeType: 'text/csv', size: 45 }],
  });
  (importCsvHistory as jest.Mock).mockResolvedValue(csvResult);
});

test('previews a selected CSV and submits only after worker confirmation', async () => {
  const user = userEvent.setup();
  await open();
  await user.press(screen.getByRole('button', { name: 'Choose CSV file' }));
  expect(await screen.findByText('2026-12-01  |  Milk  |  40')).toBeOnTheScreen();
  expect(importCsvHistory).not.toHaveBeenCalled();

  await user.press(screen.getByRole('button', { name: 'Import 1 rows for review' }));
  expect(importCsvHistory).toHaveBeenCalledWith('worker-token', expect.any(String), 'file:///bank.csv', 'bank.csv', 'text/csv');
  expect(await screen.findByText('Import saved for review')).toBeOnTheScreen();
  expect(screen.getByText('These records are not yet classified as income.')).toBeOnTheScreen();
});

test('does not offer import when the required CSV columns are absent', async () => {
  const fileSystem = jest.requireMock('expo-file-system');
  fileSystem.File.mockImplementation(() => ({ text: async () => 'date,description\n2026-12-01,Transfer' }));
  const user = userEvent.setup();
  await open();
  await user.press(screen.getByRole('button', { name: 'Choose CSV file' }));
  expect(await screen.findByText(/CSV needs amount and description columns/)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: /Import .* rows for review/ })).not.toBeOnTheScreen();
  expect(importCsvHistory).not.toHaveBeenCalled();
});
