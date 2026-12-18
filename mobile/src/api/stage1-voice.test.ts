import { ApiError, request } from './client';
import { interpretCaptureText } from './stage1';

jest.mock('./client', () => {
  const actual = jest.requireActual('./client');
  return { ...actual, request: jest.fn() };
});

const mockedRequest = request as jest.MockedFunction<typeof request>;

afterEach(() => {
  jest.useRealTimers();
  mockedRequest.mockReset();
});

test('an incomplete but successful response remains available for worker review', async () => {
  const response = { safeForWorkCapture: false, reviewReasons: ['Add the customer name.'] };
  mockedRequest.mockResolvedValueOnce(response);
  await expect(interpretCaptureText('test-token', 'work 5000 rupees', 'en', 'stream-id'))
    .resolves.toMatchObject(response);
});

test('interpretation response cannot leave the recording busy indefinitely', async () => {
  jest.useFakeTimers();
  mockedRequest.mockImplementationOnce(() => new Promise(() => {}));
  const pending = interpretCaptureText('test-token', 'work 5000 rupees', 'en', 'stream-id');
  const assertion = expect(pending).rejects.toMatchObject({ code: 'NETWORK_TIMEOUT' } satisfies Partial<ApiError>);
  await jest.advanceTimersByTimeAsync(45_000);
  await assertion;
});
