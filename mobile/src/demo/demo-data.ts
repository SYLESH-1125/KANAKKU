import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { addDue } from '@/db/dues';
import {
  addAcknowledgement,
  addRecord,
  type Category,
  type Direction,
  type PaymentMethod,
} from '@/db/records';
import { addFamily, familyMember, useFamily } from '@/profile/family';
import { daysBefore, fromDay, monthBefore, monthOf, toDay, type Day } from '@/utils/dates';

/**
 * Made-up records of a tailor earning ₹15,000 to ₹25,000 a month, for showing the app. They start
 * four months back so every screen has finished months to work with, and include a few problems
 * on purpose: an entry made twice, a customer who disagreed, and money from a relative.
 *
 * They never leave this phone: each is listed in demo_records first, and the database then keeps
 * it out of the queue for the server.
 */

type Entry = {
  direction: Direction;
  day: Day;
  rupees: number;
  description: string;
  method: PaymentMethod;
  category: Category;
  name?: string;
  /** What the customer said: agreed, or disagreed and says they paid this much. */
  answer?: 'AGREED' | { paidRupees: number };
};

const ORDERS = [
  { description: 'Blouse stitching', rupees: 500 },
  { description: 'Blouse with lining', rupees: 650 },
  { description: 'Alteration', rupees: 200 },
  { description: 'Salwar suit stitching', rupees: 800 },
  { description: 'School uniform', rupees: 450 },
  { description: 'Saree fall and pico', rupees: 250 },
  { description: 'Churidar stitching', rupees: 600 },
];
const CUSTOMERS = [
  'Kavitha',
  'Revathi',
  'Priya',
  'Selvi',
  'Anitha',
  'Malar',
  'Deepa',
  'Sumathi',
  'Jaya',
  'Banu',
  'Saranya',
  'Geetha',
];
export const DEMO_RELATIVE = { name: 'Lakshmi', phone: '' };

/** The same "random" choices every time, so the demo looks the same on every phone. */
function chooser(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}

export function demoEntries(today: Day): Entry[] {
  const { next, pick } = chooser(7);
  const first = `${monthBefore(monthOf(today), 4)}-01`;
  const entries: Entry[] = [];
  for (let day = first; day <= today; day = daysBefore(day, -1)) {
    const date = fromDay(day).getDate();
    const sunday = fromDay(day).getDay() === 0;

    // Work: none on Sundays, otherwise one or two orders, now and then a bridal blouse.
    const orders = sunday ? 0 : next() < 0.3 ? 2 : 1;
    const prices = new Set<number>();
    for (let n = 0; n < orders; n += 1) {
      let order = next() < 0.04 ? { description: 'Bridal blouse', rupees: 2200 } : pick(ORDERS);
      // Two orders of one price on one day would look like the same payment written twice.
      while (prices.has(order.rupees)) order = pick(ORDERS);
      prices.add(order.rupees);
      entries.push({
        direction: 'IN',
        day,
        rupees: order.rupees,
        description: order.description,
        method: next() < 0.6 ? 'CASH' : 'UPI',
        category: 'WORK_INCOME',
        name: pick(CUSTOMERS),
        answer: next() < 0.6 ? 'AGREED' : undefined,
      });
    }

    // Spending for the work and the home.
    if (date % 10 === 3) {
      entries.push({
        direction: 'OUT',
        day,
        rupees: 800 + Math.round(next() * 7) * 100,
        description: 'Lining cloth and thread',
        method: next() < 0.5 ? 'CASH' : 'UPI',
        category: 'BUSINESS_EXPENSE',
        name: 'Sri Murugan Textiles',
      });
    }
    if (date === 5) {
      entries.push({
        direction: 'OUT',
        day,
        rupees: 4000,
        description: 'House rent',
        method: 'BANK',
        category: 'HOUSEHOLD_EXPENSE',
        name: 'Owner',
      });
    }
    if (date === 10) {
      entries.push({
        direction: 'OUT',
        day,
        rupees: 1000,
        description: 'Self-help group loan',
        method: 'CASH',
        category: 'LOAN_REPAYMENT',
        name: 'Magalir SHG',
      });
    }
    if (date === 15) {
      entries.push({
        direction: 'OUT',
        day,
        rupees: 450,
        description: 'Electricity bill',
        method: 'UPI',
        category: 'HOUSEHOLD_EXPENSE',
      });
      entries.push({
        direction: 'OUT',
        day,
        rupees: 200,
        description: 'Machine oil and needles',
        method: 'CASH',
        category: 'BUSINESS_EXPENSE',
      });
    }
    if (sunday) {
      entries.push({
        direction: 'OUT',
        day,
        rupees: 700 + Math.round(next() * 4) * 100,
        description: 'Groceries',
        method: 'CASH',
        category: 'HOUSEHOLD_EXPENSE',
      });
    }
  }

  // Each finished month ends between ₹16,000 and ₹24,000 of work, whatever today is.
  for (let back = 1; back <= 4; back += 1) {
    const month = monthBefore(monthOf(today), back);
    const work = () =>
      entries.filter(({ category, day }) => category === 'WORK_INCOME' && monthOf(day) === month);
    const total = () => work().reduce((sum, { rupees }) => sum + rupees, 0);
    while (total() > 24_000) entries.splice(entries.indexOf(work().at(-1)!), 1);
    for (let date = 2; total() < 16_000; date += 1) {
      entries.push({
        direction: 'IN',
        day: `${month}-${String(date).padStart(2, '0')}`,
        rupees: 1800,
        description: 'Blouses for a function',
        method: 'UPI',
        category: 'WORK_INCOME',
        name: pick(CUSTOMERS),
      });
    }
  }

  // The problems, placed where they are easy to find.
  const at = (back: number) => daysBefore(today, back);
  entries.push(
    // The loan the group payments on the 10th repay.
    {
      direction: 'IN',
      day: first,
      rupees: 10_000,
      description: 'Self-help group loan',
      method: 'CASH',
      category: 'LOAN_RECEIVED',
      name: 'Magalir SHG',
    },
    {
      direction: 'OUT',
      day: at(40),
      rupees: 1200,
      description: 'Sewing machine repair',
      method: 'CASH',
      category: 'BUSINESS_EXPENSE',
      name: 'Raja Machine Works',
    },
    // A customer who says she paid less than written.
    {
      direction: 'IN',
      day: at(9),
      rupees: 1200,
      description: 'Two blouses with lining',
      method: 'CASH',
      category: 'WORK_INCOME',
      name: 'Revathi',
      answer: { paidRupees: 800 },
    },
    // Money from a relative, which does not count as earnings.
    {
      direction: 'IN',
      day: at(20),
      rupees: 2000,
      description: 'Salwar suits for the family',
      method: 'UPI',
      category: 'WORK_INCOME',
      name: DEMO_RELATIVE.name,
    },
    // The same payment written down twice.
    {
      direction: 'IN',
      day: at(6),
      rupees: 650,
      description: 'Salwar suit stitching',
      method: 'CASH',
      category: 'WORK_INCOME',
      name: 'Deepa',
    },
    {
      direction: 'IN',
      day: at(6),
      rupees: 650,
      description: 'Salwar suit stitching',
      method: 'CASH',
      category: 'WORK_INCOME',
      name: 'Deepa',
    }
  );
  return entries.filter(({ day }) => day <= today);
}

export async function hasDemoData(db: SQLiteDatabase): Promise<boolean> {
  return (await db.getFirstAsync('SELECT 1 FROM demo_records LIMIT 1')) !== null;
}

/** Adds the demo once. Gives how many records were added, or zero when it was already there. */
export async function loadDemoData(db: SQLiteDatabase, today = toDay(new Date())): Promise<number> {
  if (await hasDemoData(db)) return 0;
  const entries = demoEntries(today);
  for (const entry of entries) {
    const id = Crypto.randomUUID();
    await db.runAsync('INSERT INTO demo_records (transaction_id) VALUES (?)', id);
    await addRecord(db, {
      id,
      direction: entry.direction,
      details: {
        amountPaise: entry.rupees * 100,
        occurredOn: entry.day,
        description: entry.description,
        paymentMethod: entry.method,
        category: entry.category,
        customerName: entry.name ?? null,
        customerPhone: null,
      },
    });
    if (entry.answer) {
      const agreed = entry.answer === 'AGREED';
      await addAcknowledgement(db, {
        transactionId: id,
        version: 1,
        answers: {
          workDone: true,
          amountRight: agreed,
          paid: true,
          paidPaise: agreed
            ? entry.rupees * 100
            : (entry.answer as { paidRupees: number }).paidRupees * 100,
        },
        language: 'ta',
        signature: null,
      });
    }
  }

  const at = (days: number) => daysBefore(today, -days);
  const dues = [
    { customerName: 'Priya', description: 'Bridal blouse', amountPaise: 180_000, dueOn: at(-10) },
    {
      customerName: 'Malar',
      description: 'Two school uniforms',
      amountPaise: 80_000,
      dueOn: at(1),
    },
    {
      customerName: 'Saranya',
      description: 'Churidar stitching',
      amountPaise: 50_000,
      dueOn: at(6),
    },
  ];
  for (const due of dues)
    await addDue(db, { id: Crypto.randomUUID(), customerPhone: null, ...due });

  const { members } = useFamily.getState();
  if (!familyMember(members, DEMO_RELATIVE.name, null)) {
    addFamily(DEMO_RELATIVE.name, DEMO_RELATIVE.phone);
  }
  return entries.length;
}
