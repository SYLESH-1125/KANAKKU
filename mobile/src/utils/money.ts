/** Money is always a whole number of paise. Decimals exist only in what people type and read. */
const PAISE_PER_RUPEE = 100;

/** ₹1 crore. Anything larger is almost certainly a typing mistake. */
export const MAX_PAISE = 1_000_000_000;

const PLAIN = /^(\d+)(?:\.(\d{1,2}))?$/;
const GROUPED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d{1,2})?$/;

/** Turns what was typed into paise, or null when it is not a usable amount. */
export function parseMoney(text: string): number | null {
  const typed = text.replace(/[₹\s]/g, '');
  const plain = GROUPED.test(typed) ? typed.replaceAll(',', '') : typed;
  const match = PLAIN.exec(plain);
  if (!match) return null;
  const paise = Number(match[1]) * PAISE_PER_RUPEE + Number((match[2] ?? '').padEnd(2, '0'));
  return paise > 0 && paise <= MAX_PAISE ? paise : null;
}

/** Plain digits for putting an amount back into a text box. */
export function editableMoney(paise: number): string {
  const rupees = Math.trunc(paise / PAISE_PER_RUPEE);
  const rest = paise % PAISE_PER_RUPEE;
  return rest === 0 ? `${rupees}` : `${rupees}.${String(rest).padStart(2, '0')}`;
}

/** ₹1,23,456.50, with Indian grouping. */
export function formatMoney(paise: number): string {
  const [rupees, rest] = editableMoney(paise).split('.');
  const lastThree = rupees.slice(-3);
  const before = rupees.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  return `₹${before ? `${before},` : ''}${lastThree}${rest ? `.${rest}` : ''}`;
}
