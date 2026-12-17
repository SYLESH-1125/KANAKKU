/** Only for the browser preview, which has no protected storage. The phone uses token-store.ts. */
const KEY = 'kanakku.session';

export const readStored = async () => localStorage.getItem(KEY);
export const writeStored = async (value: string) => localStorage.setItem(KEY, value);
export const clearStored = async () => localStorage.removeItem(KEY);
