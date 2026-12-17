import 'expo-sqlite/localStorage/install';

import * as Crypto from 'expo-crypto';
import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const member = z.object({
  id: z.string(),
  name: z.string().max(60),
  /** +91 and ten digits, or empty. */
  phone: z.string().max(16),
});
export type FamilyMember = z.infer<typeof member>;

/**
 * The worker's family. Money from or to them is not earnings. The list holds other people's
 * names and numbers, so it stays on this phone only: it is not sent to the server or backed up.
 */
export const useFamily = create<{ members: FamilyMember[] }>()(
  persist(() => ({ members: [] as FamilyMember[] }), {
    name: 'kanakku.family',
    storage: createJSONStorage(() => localStorage),
    merge: (saved, current) => {
      const checked = z.object({ members: z.array(member) }).safeParse(saved);
      return checked.success ? { members: checked.data.members } : current;
    },
  })
);

export const addFamily = (name: string, phone: string) =>
  useFamily.setState(({ members }) => ({
    members: [...members, { id: Crypto.randomUUID(), name: name.trim(), phone }],
  }));

export const removeFamily = (id: string) =>
  useFamily.setState(({ members }) => ({ members: members.filter((one) => one.id !== id) }));

export const forgetFamily = () => useFamily.setState({ members: [] });

const words = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const lastTen = (phone: string | null) => (phone ? phone.replace(/\D/g, '').slice(-10) : '');

/**
 * The family member a payment is with, or null. The phone number decides when both have one.
 * Otherwise every word of the family name must be in the other name: "Sylesh" matches the bank's
 * "SYLESH PAVENDAN", but "Ravi" does not match "Ravindran".
 */
export function familyMember(
  family: FamilyMember[],
  name: string | null,
  phone: string | null
): FamilyMember | null {
  const number = lastTen(phone);
  const given = new Set(words(name ?? ''));
  return (
    family.find((one) => {
      const theirs = lastTen(one.phone);
      if (number.length === 10 && theirs.length === 10) return number === theirs;
      const needed = words(one.name);
      return needed.length > 0 && needed.every((word) => given.has(word));
    }) ?? null
  );
}
