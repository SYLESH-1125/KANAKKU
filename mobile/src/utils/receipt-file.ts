import { Directory, File, Paths } from 'expo-file-system';

/** Payment receipts stay in KANAKKU's own folder on the phone, exactly as they were chosen. */
const receiptFile = (name: string) => new File(Paths.document, 'receipts', name);

export const readBytes = (uri: string): Promise<Uint8Array<ArrayBuffer>> => new File(uri).bytes();

/** The name comes from the file's contents, so a complete file already there is the same file. */
export async function keepReceipt(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  new Directory(Paths.document, 'receipts').create({ intermediates: true, idempotent: true });
  const file = receiptFile(name);
  if (file.exists && file.size === bytes.length) return;
  file.create({ overwrite: true });
  file.write(bytes);
}

export async function keptReceipt(name: string): Promise<string | null> {
  const file = receiptFile(name);
  return file.exists ? file.uri : null;
}

export async function keptBytes(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const file = receiptFile(name);
  return file.exists ? file.bytes() : null;
}

/** For logging out, after the worker's account has a copy. */
export async function removeKeptFiles(): Promise<void> {
  const folder = new Directory(Paths.document, 'receipts');
  if (folder.exists) folder.delete();
}
