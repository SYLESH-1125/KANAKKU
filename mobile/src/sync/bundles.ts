import type { SQLiteDatabase } from 'expo-sqlite';

import { addOnly } from '@/db/schema';

/** One record with its whole history, as the server sends and receives it. */
export type Bundle = {
  transaction: { id: string } & Row;
  versions: Row[];
  acknowledgements: Row[];
  receipt: Row | null;
  bill: Row | null;
};
type Value = string | number | boolean | null;
type Row = Record<string, Value>;

/** The columns that travel. The names change from amount_paise here to amountPaise there. */
const tables = {
  transactions: ['id', 'public_id', 'direction', 'source', 'recorded_at'],
  transaction_versions: [
    'version',
    'amount_paise',
    'occurred_on',
    'description',
    'payment_method',
    'category',
    'customer_name',
    'customer_phone',
    'work_type',
    'ordered_on',
    'completed_on',
    'repeat_customer',
    'part_payment',
    'notes',
    'cancelled',
    'reason',
    'created_at',
  ],
  acknowledgements: [
    'version',
    'method',
    'outcome',
    'language',
    'signature',
    'work_done',
    'amount_right',
    'paid',
    'paid_paise',
    'answered_at',
    'confirmer',
    'device',
  ],
  receipts: [
    'fingerprint',
    'file_name',
    'read_amount_paise',
    'read_paid_on',
    'read_reference',
    'read_outcome',
    'added_at',
  ],
  bills: ['fingerprint', 'file_name', 'added_at'],
} as const;
type Table = keyof typeof tables;

const flags = new Set([
  'repeat_customer',
  'part_payment',
  'cancelled',
  'work_done',
  'amount_right',
  'paid',
]);

const camel = (name: string) => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

async function readRows(db: SQLiteDatabase, table: Table, id: string, order = '1') {
  const key = table === 'transactions' ? 'id' : 'transaction_id';
  const rows = await db.getAllAsync<Record<string, string | number | null>>(
    `SELECT ${tables[table].join(', ')} FROM ${table} WHERE ${key} = ? ORDER BY ${order}`,
    id
  );
  return rows.map((row) =>
    Object.fromEntries(
      tables[table].map((name): [string, Value] => [
        camel(name),
        flags.has(name) && row[name] !== null ? row[name] === 1 : row[name],
      ])
    )
  );
}

export async function readBundle(db: SQLiteDatabase, id: string): Promise<Bundle | null> {
  const [transaction] = await readRows(db, 'transactions', id);
  if (!transaction) return null;
  return {
    transaction: transaction as Bundle['transaction'],
    versions: await readRows(db, 'transaction_versions', id, 'version'),
    acknowledgements: await readRows(db, 'acknowledgements', id, 'id'),
    receipt: (await readRows(db, 'receipts', id))[0] ?? null,
    bill: (await readRows(db, 'bills', id))[0] ?? null,
  };
}

async function insertRows(db: SQLiteDatabase, table: Table, id: string, rows: Row[]) {
  const names = tables[table];
  const columns = table === 'transactions' ? names : ['transaction_id', ...names];
  for (const row of rows) {
    const values = names.map((name) => {
      const value = row[camel(name)] ?? null;
      return typeof value === 'boolean' ? Number(value) : value;
    });
    await db.runAsync(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      table === 'transactions' ? values : [id, ...values]
    );
  }
}

// Children first, so no row is ever left pointing at nothing.
const inDeleteOrder: Table[] = [
  'bills',
  'receipts',
  'acknowledgements',
  'transaction_versions',
  'transactions',
];

/**
 * Lets records be removed for the length of one task, then protects them again. Only for putting
 * the server's merged copy in place, and for logging out. Use it inside a transaction.
 */
async function unprotected(db: SQLiteDatabase, task: () => Promise<void>) {
  for (const table of inDeleteOrder) {
    await db.execAsync(`DROP TRIGGER ${table}_no_update; DROP TRIGGER ${table}_no_delete;`);
  }
  await task();
  for (const table of inDeleteOrder) await db.execAsync(addOnly(table));
}

/**
 * Puts the server's copies in place. It already contains everything this phone sent, so nothing is
 * lost. Returns how many were really different. Use it inside a transaction.
 */
export async function storeBundles(db: SQLiteDatabase, bundles: Bundle[]): Promise<number> {
  const different: Bundle[] = [];
  for (const bundle of bundles) {
    const mine = await readBundle(db, bundle.transaction.id);
    if (JSON.stringify(mine) !== JSON.stringify(tidy(bundle))) different.push(bundle);
  }
  if (different.length === 0) return 0;

  await unprotected(db, async () => {
    for (const bundle of different) {
      const { id } = bundle.transaction;
      for (const table of inDeleteOrder) {
        const key = table === 'transactions' ? 'id' : 'transaction_id';
        await db.runAsync(`DELETE FROM ${table} WHERE ${key} = ?`, id);
      }
      await insertRows(db, 'transactions', id, [bundle.transaction]);
      await insertRows(db, 'transaction_versions', id, bundle.versions);
      await insertRows(db, 'acknowledgements', id, bundle.acknowledgements);
      await insertRows(db, 'receipts', id, bundle.receipt ? [bundle.receipt] : []);
      await insertRows(db, 'bills', id, bundle.bill ? [bundle.bill] : []);
      // Storing it also queued it for sending. It came from there.
      await db.runAsync('DELETE FROM outbox WHERE transaction_id = ?', id);
    }
  });
  return different.length;
}

/** The same fields in the same order as readBundle, so the two can be compared as text. */
function tidy(bundle: Bundle): Bundle {
  const pick = (table: Table, row: Row): Row =>
    Object.fromEntries(tables[table].map((name) => [camel(name), row[camel(name)] ?? null]));
  return {
    transaction: pick('transactions', bundle.transaction) as Bundle['transaction'],
    versions: bundle.versions.map((row) => pick('transaction_versions', row)),
    acknowledgements: bundle.acknowledgements.map((row) => pick('acknowledgements', row)),
    receipt: bundle.receipt && pick('receipts', bundle.receipt),
    bill: bundle.bill && pick('bills', bundle.bill),
  };
}

/** Removes every record from this phone. Use it inside a transaction. */
export async function removeEverything(db: SQLiteDatabase): Promise<void> {
  await unprotected(db, async () => {
    for (const table of inDeleteOrder) await db.execAsync(`DELETE FROM ${table};`);
  });
  // These exist only here, so the worker is told before logging out.
  await db.execAsync(`DELETE FROM due_payments; DELETE FROM dues;
    DROP TRIGGER score_runs_no_delete; DELETE FROM score_runs; DROP TRIGGER score_runs_no_update;
    ${addOnly('score_runs')}`);
  await db.execAsync('DELETE FROM outbox; DELETE FROM sync_state;');
}
