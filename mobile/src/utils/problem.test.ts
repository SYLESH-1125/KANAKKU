import { ApiError } from '@/api/client';

import { problemText } from './problem';

it('tells the worker when the code could not be sent', () => {
  expect(problemText(new ApiError('CODE_NOT_SENT', 503))).toBe('CODE_NOT_SENT');
});

it('falls back to a general message for an unknown problem', () => {
  expect(problemText(new ApiError('SOMETHING_NEW', 500))).toBe('serverProblem');
});
