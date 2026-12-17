import { formatMoney, parseMoney } from './money';

test.each([
  ['500', 50000],
  ['500.5', 50050],
  ['0.10', 10],
  ['1,23,456.78', 12345678],
  [' ₹ 1500 ', 150000],
  ['19.99', 1999],
])('reads %s as %i paise', (text, paise) => {
  expect(parseMoney(text)).toBe(paise);
});

test.each(['', '0', '-5', '1.234', '1,50', '12a', '1.2.3', '10000000.01'])('refuses "%s"', (text) => {
  expect(parseMoney(text)).toBeNull();
});

test.each([
  [50000, '₹500'],
  [50050, '₹500.50'],
  [5, '₹0.05'],
  [12345678, '₹1,23,456.78'],
  [1000000000, '₹1,00,00,000'],
  [0, '₹0'],
])('shows %i paise as %s', (paise, text) => {
  expect(formatMoney(paise)).toBe(text);
});
