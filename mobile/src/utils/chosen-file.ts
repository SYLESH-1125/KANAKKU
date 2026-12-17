import * as Crypto from 'expo-crypto';

import { readBytes } from './receipt-file';

export type ChosenFile = {
  uri: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** SHA-256 of the contents. */
  fingerprint: string;
  /** Made from the contents, never from the name the phone gave. */
  name: string;
};

const MAX_BYTES = 10_000_000;

/** Null when the file is not a PNG, JPG, WEBP or PDF, judged by its contents. */
export async function openChosen(uri: string): Promise<ChosenFile | 'TOO_LARGE' | null> {
  const bytes = await readBytes(uri);
  if (bytes.length > MAX_BYTES) return 'TOO_LARGE';
  const type = fileType(bytes);
  if (!type) return null;
  const hash = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  const fingerprint = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  return { uri, bytes, fingerprint, name: `${fingerprint}.${type}` };
}

function fileType(bytes: Uint8Array): 'png' | 'jpg' | 'webp' | 'pdf' | null {
  const start = String.fromCharCode(...bytes.subarray(0, 12));
  if (start.startsWith('\x89PNG')) return 'png';
  if (start.startsWith('\xff\xd8\xff')) return 'jpg';
  if (start.startsWith('RIFF') && start.endsWith('WEBP')) return 'webp';
  return start.startsWith('%PDF-') ? 'pdf' : null;
}
