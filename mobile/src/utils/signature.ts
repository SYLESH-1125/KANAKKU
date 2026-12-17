/** A signature as drawn lines, kept small enough to sit beside its record. */
export type Signature = { width: number; height: number; path: string };

const PATH = /^[ML0-9 .-]+$/;

export const saveSignature = (signature: Signature): string => JSON.stringify(signature);

/** Reads a stored signature, refusing anything that is not plain lines. */
export function readSignature(stored: string | null): Signature | null {
  if (!stored) return null;
  try {
    const { width, height, path } = JSON.parse(stored) as Signature;
    return Number.isFinite(width) && Number.isFinite(height) && PATH.test(path)
      ? { width, height, path }
      : null;
  } catch {
    return null;
  }
}
