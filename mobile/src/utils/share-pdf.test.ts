import { Platform } from 'react-native';

import { sharePdfBytes } from './share-pdf';
import { File } from 'expo-file-system';

const mockCreate = jest.fn();
const mockWrite = jest.fn();
const mockShare = jest.fn().mockResolvedValue(undefined);
const mockAvailable = jest.fn().mockResolvedValue(true);

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn().mockImplementation(() => ({ uri: 'file:///cache/report.pdf', create: mockCreate,
    write: mockWrite, exists: true, get size() { return 13; },
    bytes: jest.fn().mockResolvedValue(new TextEncoder().encode('%PDF-1.7 test')) })),
}));
jest.mock('expo-sharing', () => ({ shareAsync: (...args: unknown[]) => mockShare(...args), isAvailableAsync: () => mockAvailable() }));
jest.mock('expo-print', () => ({ printAsync: jest.fn(), printToFileAsync: jest.fn() }));

describe('sharePdfBytes', () => {
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    jest.clearAllMocks();
  });

  it('writes and shares an actual PDF file', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7 test');
    await sharePdfBytes(bytes, 'Financial report', 'report.pdf');
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockWrite).toHaveBeenCalledWith(bytes);
    expect(mockShare).toHaveBeenCalledWith('file:///cache/report.pdf', expect.objectContaining({
      mimeType: 'application/pdf', dialogTitle: 'Financial report',
    }));
  });

  it('rejects invalid bytes without sharing', async () => {
    await expect(sharePdfBytes(new TextEncoder().encode('not a pdf'), 'Report')).rejects.toThrow('INVALID_PDF');
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('waits for the PDF write to finish before opening the share sheet', async () => {
    let finishWrite: (() => void) | undefined;
    mockWrite.mockImplementationOnce(() => new Promise<void>(resolve => { finishWrite = resolve; }));
    const operation = sharePdfBytes(new TextEncoder().encode('%PDF-1.7 test'), 'Report');
    await Promise.resolve();
    expect(mockShare).not.toHaveBeenCalled();
    finishWrite?.();
    await operation;
    expect(mockShare).toHaveBeenCalledTimes(1);
    expect(File).toHaveBeenCalled();
  });
});
