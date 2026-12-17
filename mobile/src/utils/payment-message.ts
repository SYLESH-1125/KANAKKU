import type { Direction, PaymentMethod } from '@/db/records';

import { daysBefore, isDay, toDay, type Day } from './dates';
import { parseMoney } from './money';

export type PaymentMessage = {
  direction: Direction;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  occurredOn: Day | null;
  name: string | null;
  /** The bank's 12-digit number for the payment. */
  reference: string | null;
};

const MONEY = /(?:₹|\brs\.?|\binr\.?)\s*([\d,]+(?:\.\d{1,2})?)/gi;
const IN = /\b(credited|received|deposited)\b/i;
const OUT = /\b(debited|paid|sent|spent|withdrawn|transferred)\b/i;
const BALANCE = /(bal(ance)?|limit|avl|available)\W*(is|:|-)?\W*$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** How long ago a message can be from. Older, or later than today, means the day was misread. */
const OLDEST_DAYS = 730;

/**
 * Most banks write the day first: 14-12-26, 14/12/2026, 14-Dec-26 or 14Dec26. Some write the year
 * first: 2026-12-14. A number with no marks between its parts, such as a balance or an account, is
 * never taken for a day.
 */
function findDay(text: string, today: Day): Day | null {
  const yearFirst = /(?<![\d.])(20\d{2})-(\d{1,2})-(\d{1,2})(?![\d])/g;
  const numbers = /(?<![\d.:])(\d{1,2})([-/.])(\d{1,2})\2(20\d{2}|\d{2})(?!\d)/g;
  const words = /(?<![\d.:])(\d{1,2})[-/. ]?([a-z]{3})[-/. ]?(20\d{2}|\d{2})(?!\d)/gi;
  const found = [
    ...[...text.matchAll(yearFirst)].map(([, year, month, date]) => [date, month, year]),
    ...[...text.matchAll(numbers)].map(([, date, , month, year]) => [date, month, year]),
    ...[...text.matchAll(words)].map(([, date, month, year]) => [date, month, year]),
  ];
  for (const [date, month, year] of found) {
    const number = /\d/.test(month) ? Number(month) : MONTHS.indexOf(month.toLowerCase()) + 1;
    const day = `${year.length === 2 ? `20${year}` : year}-${String(number).padStart(2, '0')}-${date.padStart(2, '0')}`;
    if (number > 0 && isDay(day) && day <= today && day > daysBefore(today, OLDEST_DAYS)) {
      return day;
    }
  }
  return null;
}

/** "Ms Camlin" is M/s Camlin, a shop: the title is not part of the name. */
const cleanName = (name: string) =>
  name
    .replace(/\s+/g, ' ')
    .replace(/^(?:m\/s|ms|mr|mrs|shri|smt)\.?\s+/i, '')
    .trim()
    .slice(0, 60);

/**
 * Reads a payment message copied from SMS, WhatsApp or a UPI app, or gives null when it does not
 * plainly say that money moved. All on the phone. Anything could have been typed here, so what it
 * gives fills a form for the worker to check, and proves nothing.
 */
export function readPaymentMessage(
  text: string,
  today: Day = toDay(new Date())
): PaymentMessage | null {
  const money = [...text.matchAll(MONEY)].find(
    (match) => !BALANCE.test(text.slice(0, match.index))
  );
  const amountPaise = money ? parseMoney(money[1]) : null;
  const coming = text.search(IN);
  const going = text.search(OUT);
  if (amountPaise === null || (coming < 0 && going < 0)) return null;
  // "Rs 500 debited from your account, RAVI credited" is money going out: the first word counts.
  const direction = going < 0 || (coming >= 0 && coming < going) ? 'IN' : 'OUT';
  const who = direction === 'IN' ? /\b(?:from|by)\s+/gi : /\b(?:payee|to|at)\s+/gi;
  const name = [...text.matchAll(who)]
    .map(
      (match) =>
        /^(?:vpa\s+)?([a-z][a-z .]*?[a-z])(?=\s+(?:on|via|ref|upi|thru|using|for|is|has)\b|\s*[(,;@\d\n/-]|\s*\.\s|\.?$)/i.exec(
          text.slice(match.index + match[0].length)
        )?.[1]
    )
    .find((found) => found && !/^(your|a\/?c|ac|account|acct|bank|upi|vpa)\b/i.test(found));
  return {
    direction,
    amountPaise,
    paymentMethod: /\b(upi|vpa|gpay|phonepe|paytm)\b/i.test(text) ? 'UPI' : 'BANK',
    occurredOn: findDay(text, today),
    name: name ? cleanName(name) || null : null,
    reference: /(?<!\d)\d{12}(?!\d)/.exec(text)?.[0] ?? null,
  };
}

/** At most this many messages are read from one paste. */
export const MAX_MESSAGES = 100;

/**
 * Splits pasted text into single messages. Messages are usually apart by an empty line. When they
 * are not, a block whose lines each read as a payment is taken one line at a time.
 */
export function splitMessages(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split('\n').filter((line) => line.trim());
      const payments = lines.filter((line) => readPaymentMessage(line) !== null);
      return lines.length > 1 && payments.length === lines.length ? lines : [block];
    })
    .map((one) => one.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, MAX_MESSAGES);
}
