/** An Indian mobile number as +91XXXXXXXXXX, or null when it is not one. */
export function parsePhone(text: string): string | null {
  const digits = text.replace(/[\s-]/g, '');
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return match ? `+91${match[1]}` : null;
}
