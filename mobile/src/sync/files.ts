import { useSession } from '@/account/session';
import { download } from '@/api/client';
import { keepReceipt, keptReceipt } from '@/utils/receipt-file';

/** Finds a photo on this phone or, on a new phone, fetches it once from the worker's account. */
export async function openKept(name: string): Promise<string | null> {
  const here = await keptReceipt(name);
  const { session } = useSession.getState();
  if (here || !session) return here;
  const fingerprint = name.split('.')[0];
  await keepReceipt(name, await download(`/files/${fingerprint}`, session.token));
  return keptReceipt(name);
}
