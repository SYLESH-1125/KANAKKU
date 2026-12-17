/** Only for the browser preview used during development. The phone uses receipt-file.ts. */
const path = (name: string) => `/kept-receipts/${name}`;

export async function readBytes(uri: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await fetch(uri)).arrayBuffer());
}

export async function keepReceipt(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const type = name.endsWith('.pdf') ? 'application/pdf' : 'image/png';
  const store = await caches.open('receipts');
  await store.put(path(name), new Response(new Blob([bytes], { type })));
}

export async function keptReceipt(name: string): Promise<string | null> {
  const found = await caches.match(path(name));
  return found ? URL.createObjectURL(await found.blob()) : null;
}

export async function keptBytes(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const found = await caches.match(path(name));
  return found ? new Uint8Array(await found.arrayBuffer()) : null;
}

export async function removeKeptFiles(): Promise<void> {
  await caches.delete('receipts');
}
