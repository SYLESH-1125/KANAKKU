import { parsePhone } from './phone';

test.each(['9876543210', '+91 98765 43210', '098765-43210', '919876543210'])('accepts %s', (text) => {
  expect(parsePhone(text)).toBe('+919876543210');
});

test.each(['12345', '1234567890', '98765432101', 'abc'])('refuses %s', (text) => {
  expect(parsePhone(text)).toBeNull();
});
