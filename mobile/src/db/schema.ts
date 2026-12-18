import type { SQLiteDatabase } from 'expo-sqlite';

export const addOnly = (table: string) =>
  ['UPDATE', 'DELETE']
    .map(
      (action) => `
  CREATE TRIGGER ${table}_no_${action.toLowerCase()} BEFORE ${action} ON ${table}
  BEGIN SELECT RAISE(ABORT, 'Saved records cannot be changed'); END;`
    )
    .join('');

/**
 * Each entry moves the phone's database up one version. Never edit one that has been released:
 * add another. Records are add-only, and the database itself enforces that.
 */
export const migrations = [
  `
  CREATE TABLE transactions (
    id TEXT PRIMARY KEY NOT NULL,
    public_id TEXT NOT NULL UNIQUE,
    direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    source TEXT NOT NULL CHECK (source IN ('MANUAL')),
    recorded_at TEXT NOT NULL
  );

  CREATE TABLE transaction_versions (
    transaction_id TEXT NOT NULL REFERENCES transactions (id),
    version INTEGER NOT NULL CHECK (version >= 1),
    amount_paise INTEGER NOT NULL CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
    occurred_on TEXT NOT NULL CHECK (occurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    description TEXT NOT NULL CHECK (length(description) > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'UPI', 'BANK')),
    category TEXT NOT NULL CHECK (category IN (
      'WORK_INCOME', 'OTHER_INCOME', 'LOAN_RECEIVED', 'LOAN_REPAYMENT', 'PERSONAL_TRANSFER',
      'REIMBURSEMENT', 'BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE'
    )),
    customer_name TEXT,
    customer_phone TEXT,
    cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1)),
    reason TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (transaction_id, version)
  );
  CREATE INDEX transaction_versions_day ON transaction_versions (occurred_on);

  CREATE TABLE acknowledgements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('WORKER_PHONE_TAP', 'WORKER_PHONE_SIGNATURE')),
    outcome TEXT NOT NULL CHECK (outcome IN ('AGREED', 'DISAGREED')),
    language TEXT NOT NULL,
    signature TEXT,
    answered_at TEXT NOT NULL,
    FOREIGN KEY (transaction_id, version) REFERENCES transaction_versions (transaction_id, version)
  );
  CREATE INDEX acknowledgements_transaction ON acknowledgements (transaction_id);

  ${['transactions', 'transaction_versions', 'acknowledgements'].map(addOnly).join('')}

  -- One row per record: its newest version and what its evidence says today.
  -- A customer's yes holds only while the facts they saw are still the facts.
  -- A customer's no holds until a later yes.
  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,

  // Payment receipts. SQLite cannot change a CHECK, so transactions is rebuilt to allow a new source.
  `
  DROP VIEW records;
  CREATE TABLE transactions_new (
    id TEXT PRIMARY KEY NOT NULL,
    public_id TEXT NOT NULL UNIQUE,
    direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    source TEXT NOT NULL CHECK (source IN ('MANUAL', 'RECEIPT')),
    recorded_at TEXT NOT NULL
  );
  INSERT INTO transactions_new SELECT id, public_id, direction, currency, source, recorded_at
    FROM transactions;
  DROP TABLE transactions;
  ALTER TABLE transactions_new RENAME TO transactions;
  ${addOnly('transactions')}

  -- The file is kept unchanged. What was read from it is kept apart from what the worker saved.
  -- The same file, or the same bank reference, can support one record only.
  CREATE TABLE receipts (
    transaction_id TEXT PRIMARY KEY NOT NULL REFERENCES transactions (id),
    fingerprint TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    read_amount_paise INTEGER,
    read_paid_on TEXT,
    read_reference TEXT UNIQUE,
    read_outcome TEXT NOT NULL CHECK (read_outcome IN ('SUCCESS', 'UNKNOWN')),
    added_at TEXT NOT NULL
  );
  ${addOnly('receipts')}

  -- As before, and a receipt supports a record only while the two still say the same thing.
  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled,
    r.file_name AS receipt_file, r.read_reference AS receipt_reference,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN r.read_outcome = 'SUCCESS'
        AND r.read_reference IS NOT NULL
        AND r.read_amount_paise = v.amount_paise
        AND r.read_paid_on = v.occurred_on
        AND v.payment_method <> 'CASH' THEN 'DIGITALLY_RECORDED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN receipts r ON r.transaction_id = t.id
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,

  // The guided entry steps, the customer's four answers, and bills for expenses.
  // transaction_versions is rebuilt because SQLite cannot change its list of payment methods.
  `
  DROP VIEW records;
  CREATE TABLE transaction_versions_new (
    transaction_id TEXT NOT NULL REFERENCES transactions (id),
    version INTEGER NOT NULL CHECK (version >= 1),
    amount_paise INTEGER NOT NULL CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
    occurred_on TEXT NOT NULL CHECK (occurred_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    description TEXT NOT NULL CHECK (length(description) > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'UPI', 'BANK', 'OTHER')),
    category TEXT NOT NULL CHECK (category IN (
      'WORK_INCOME', 'OTHER_INCOME', 'LOAN_RECEIVED', 'LOAN_REPAYMENT', 'PERSONAL_TRANSFER',
      'REIMBURSEMENT', 'BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE'
    )),
    customer_name TEXT,
    customer_phone TEXT,
    cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1)),
    reason TEXT,
    created_at TEXT NOT NULL,
    work_type TEXT,
    ordered_on TEXT,
    completed_on TEXT,
    repeat_customer INTEGER CHECK (repeat_customer IN (0, 1)),
    part_payment INTEGER NOT NULL DEFAULT 0 CHECK (part_payment IN (0, 1)),
    notes TEXT,
    PRIMARY KEY (transaction_id, version)
  );
  INSERT INTO transaction_versions_new (
    transaction_id, version, amount_paise, occurred_on, description, payment_method, category,
    customer_name, customer_phone, cancelled, reason, created_at
  ) SELECT transaction_id, version, amount_paise, occurred_on, description, payment_method,
    category, customer_name, customer_phone, cancelled, reason, created_at
    FROM transaction_versions;
  DROP TABLE transaction_versions;
  ALTER TABLE transaction_versions_new RENAME TO transaction_versions;
  CREATE INDEX transaction_versions_day ON transaction_versions (occurred_on);
  ${addOnly('transaction_versions')}

  -- Empty for answers given before the four questions existed.
  ALTER TABLE acknowledgements ADD COLUMN work_done INTEGER CHECK (work_done IN (0, 1));
  ALTER TABLE acknowledgements ADD COLUMN amount_right INTEGER CHECK (amount_right IN (0, 1));
  ALTER TABLE acknowledgements ADD COLUMN paid INTEGER CHECK (paid IN (0, 1));
  ALTER TABLE acknowledgements ADD COLUMN paid_paise INTEGER CHECK (paid_paise >= 0);

  -- A photo of a shop bill or similar. It supports what was bought, not that money moved.
  CREATE TABLE bills (
    transaction_id TEXT PRIMARY KEY NOT NULL REFERENCES transactions (id),
    fingerprint TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    added_at TEXT NOT NULL
  );
  ${addOnly('bills')}

  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled, v.work_type, v.ordered_on, v.completed_on,
    v.repeat_customer, v.part_payment, v.notes, b.file_name AS bill_file,
    r.file_name AS receipt_file, r.read_reference AS receipt_reference,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN r.read_outcome = 'SUCCESS'
        AND r.read_reference IS NOT NULL
        AND r.read_amount_paise = v.amount_paise
        AND r.read_paid_on = v.occurred_on
        AND v.payment_method IN ('UPI', 'BANK') THEN 'DIGITALLY_RECORDED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN receipts r ON r.transaction_id = t.id
  LEFT JOIN bills b ON b.transaction_id = t.id
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,

  // Accounts and sync. acknowledgements is rebuilt to allow answers from the customer's own phone.
  `
  DROP VIEW records;
  CREATE TABLE acknowledgements_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    method TEXT NOT NULL CHECK (method IN (
      'WORKER_PHONE_TAP', 'WORKER_PHONE_SIGNATURE', 'CUSTOMER_LINK'
    )),
    outcome TEXT NOT NULL CHECK (outcome IN ('AGREED', 'DISAGREED')),
    language TEXT NOT NULL,
    signature TEXT,
    answered_at TEXT NOT NULL,
    work_done INTEGER CHECK (work_done IN (0, 1)),
    amount_right INTEGER CHECK (amount_right IN (0, 1)),
    paid INTEGER CHECK (paid IN (0, 1)),
    paid_paise INTEGER CHECK (paid_paise >= 0),
    FOREIGN KEY (transaction_id, version) REFERENCES transaction_versions (transaction_id, version)
  );
  INSERT INTO acknowledgements_new SELECT id, transaction_id, version, method, outcome, language,
    signature, answered_at, work_done, amount_right, paid, paid_paise FROM acknowledgements;
  DROP TABLE acknowledgements;
  ALTER TABLE acknowledgements_new RENAME TO acknowledgements;
  CREATE INDEX acknowledgements_transaction ON acknowledgements (transaction_id);
  ${addOnly('acknowledgements')}

  -- Records that the server does not have yet, or not completely. The database fills this in
  -- itself, so no part of the app can forget to. The mark changes with every change, so a record
  -- edited while it was being sent is sent again.
  CREATE TABLE outbox (transaction_id TEXT PRIMARY KEY NOT NULL, mark TEXT NOT NULL);
  INSERT INTO outbox SELECT id, hex(randomblob(8)) FROM transactions;
  ${['transaction_versions', 'acknowledgements', 'receipts', 'bills']
    .map(
      (table) => `
  CREATE TRIGGER ${table}_to_send AFTER INSERT ON ${table}
  BEGIN INSERT OR REPLACE INTO outbox VALUES (NEW.transaction_id, hex(randomblob(8))); END;`
    )
    .join('')}

  -- Whose records these are, and the last change received from the server.
  CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);

  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled, v.work_type, v.ordered_on, v.completed_on,
    v.repeat_customer, v.part_payment, v.notes, b.file_name AS bill_file,
    r.file_name AS receipt_file, r.read_reference AS receipt_reference,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN r.read_outcome = 'SUCCESS'
        AND r.read_reference IS NOT NULL
        AND r.read_amount_paise = v.amount_paise
        AND r.read_paid_on = v.occurred_on
        AND v.payment_method IN ('UPI', 'BANK') THEN 'DIGITALLY_RECORDED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN receipts r ON r.transaction_id = t.id
  LEFT JOIN bills b ON b.transaction_id = t.id
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,

  // Money customers still owe, and the history of the score. Both stay on this phone for now.
  `
  CREATE TABLE dues (
    id TEXT PRIMARY KEY NOT NULL,
    customer_name TEXT NOT NULL CHECK (length(customer_name) > 0),
    customer_phone TEXT,
    description TEXT NOT NULL CHECK (length(description) > 0),
    amount_paise INTEGER NOT NULL CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
    due_on TEXT CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL,
    closed_at TEXT
  );
  -- No link to transactions: a record is taken out and put back while the two phones are matched.
  CREATE TABLE due_payments (
    transaction_id TEXT PRIMARY KEY NOT NULL,
    due_id TEXT NOT NULL REFERENCES dues (id)
  );
  CREATE TABLE score_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    total INTEGER CHECK (total BETWEEN 0 AND 100),
    checked INTEGER NOT NULL,
    parts TEXT NOT NULL,
    version INTEGER NOT NULL
  );
  ${addOnly('score_runs')}
  `,
  // Who answered a customer link, as codes made by the server. They show one person or phone
  // answering for several customers.
  `
  DROP VIEW records;
  ALTER TABLE acknowledgements ADD COLUMN confirmer TEXT;
  ALTER TABLE acknowledgements ADD COLUMN device TEXT;
  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled, v.work_type, v.ordered_on, v.completed_on,
    v.repeat_customer, v.part_payment, v.notes, b.file_name AS bill_file,
    r.file_name AS receipt_file, r.read_reference AS receipt_reference,
    a.method AS confirm_method, a.confirmer, a.device AS confirm_device,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN r.read_outcome = 'SUCCESS'
        AND r.read_reference IS NOT NULL
        AND r.read_amount_paise = v.amount_paise
        AND r.read_paid_on = v.occurred_on
        AND v.payment_method IN ('UPI', 'BANK') THEN 'DIGITALLY_RECORDED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN receipts r ON r.transaction_id = t.id
  LEFT JOIN bills b ON b.transaction_id = t.id
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,
  // Records sent on WhatsApp and saved on the server. SQLite cannot change a CHECK, so
  // transactions is rebuilt again to allow the new source.
  `
  DROP VIEW records;
  CREATE TABLE transactions_new (
    id TEXT PRIMARY KEY NOT NULL,
    public_id TEXT NOT NULL UNIQUE,
    direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    source TEXT NOT NULL CHECK (source IN ('MANUAL', 'RECEIPT', 'WHATSAPP')),
    recorded_at TEXT NOT NULL
  );
  INSERT INTO transactions_new SELECT id, public_id, direction, currency, source, recorded_at
    FROM transactions;
  DROP TABLE transactions;
  ALTER TABLE transactions_new RENAME TO transactions;
  ${addOnly('transactions')}
  CREATE VIEW records AS
  SELECT
    t.id, t.public_id, t.direction, t.currency, t.source, t.recorded_at,
    v.version, v.amount_paise, v.occurred_on, v.description, v.payment_method, v.category,
    v.customer_name, v.customer_phone, v.cancelled, v.work_type, v.ordered_on, v.completed_on,
    v.repeat_customer, v.part_payment, v.notes, b.file_name AS bill_file,
    r.file_name AS receipt_file, r.read_reference AS receipt_reference,
    a.method AS confirm_method, a.confirmer, a.device AS confirm_device,
    CASE
      WHEN a.outcome = 'DISAGREED' THEN 'DISPUTED'
      WHEN r.read_outcome = 'SUCCESS'
        AND r.read_reference IS NOT NULL
        AND r.read_amount_paise = v.amount_paise
        AND r.read_paid_on = v.occurred_on
        AND v.payment_method IN ('UPI', 'BANK') THEN 'DIGITALLY_RECORDED'
      WHEN a.outcome = 'AGREED'
        AND seen.amount_paise = v.amount_paise
        AND seen.occurred_on = v.occurred_on
        AND seen.description = v.description
        AND seen.payment_method = v.payment_method
        AND seen.customer_name IS v.customer_name THEN 'CUSTOMER_CORROBORATED'
      ELSE 'WORKER_DECLARED'
    END AS evidence_status
  FROM transactions t
  JOIN transaction_versions v ON v.transaction_id = t.id
    AND v.version = (SELECT max(version) FROM transaction_versions WHERE transaction_id = t.id)
  LEFT JOIN receipts r ON r.transaction_id = t.id
  LEFT JOIN bills b ON b.transaction_id = t.id
  LEFT JOIN acknowledgements a
    ON a.id = (SELECT max(id) FROM acknowledgements WHERE transaction_id = t.id)
  LEFT JOIN transaction_versions seen
    ON seen.transaction_id = a.transaction_id AND seen.version = a.version;
  `,
  `
  -- Made-up records for showing the app. They stay on this phone: the database takes them out of
  -- the queue for the server whenever they are put in it, so no part of the app can send them.
  CREATE TABLE demo_records (transaction_id TEXT PRIMARY KEY NOT NULL);
  CREATE TRIGGER demo_records_not_sent AFTER INSERT ON outbox
  WHEN NEW.transaction_id IN (SELECT transaction_id FROM demo_records)
  BEGIN DELETE FROM outbox WHERE transaction_id = NEW.transaction_id; END;
  `,
  `
  -- A durable retry queue for structured Stage 1 claims. The server is authoritative once synced.
  CREATE TABLE stage1_capture_queue (
    client_request_id TEXT PRIMARY KEY NOT NULL,
    payload TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('PENDING', 'SYNCED', 'FAILED')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_error TEXT,
    server_capture_id TEXT,
    server_work_event_id TEXT,
    outbox_event_id TEXT
  );
  CREATE INDEX stage1_capture_queue_state ON stage1_capture_queue(state, created_at);
  `,
  `
  -- Older captures have no proven worker owner. Preserve them on the device,
  -- but never send them under a later authenticated session.
  ALTER TABLE stage1_capture_queue ADD COLUMN worker_id TEXT;
  CREATE INDEX stage1_capture_queue_worker_state
    ON stage1_capture_queue(worker_id, state, created_at);
  `,
];

export async function migrate(db: SQLiteDatabase): Promise<void> {
  // Links between tables are not checked while tables are rebuilt. They are checked below, before
  // the change is kept, and switched on again whatever happens.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
  try {
    await upgrade(db);
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON;');
  }
}

async function upgrade(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > migrations.length) {
    throw new Error('These records were saved by a newer version of KANAKKU');
  }
  if (current === migrations.length) return;
  await db.withTransactionAsync(async () => {
    for (const migration of migrations.slice(current)) await db.execAsync(migration);
    const broken = await db.getAllAsync('PRAGMA foreign_key_check');
    if (broken.length > 0) throw new Error('The saved records could not be upgraded');
    await db.execAsync(`PRAGMA user_version = ${migrations.length}`);
  });
}
