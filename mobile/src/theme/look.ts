import 'expo-sqlite/localStorage/install';

import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const people = ['WOMAN', 'MAN', 'NOT_SAID'] as const;
export const lookColors = ['blue', 'pink'] as const;
export const officers = ['man', 'woman'] as const;

const shape = z.object({
  /** Only used to choose the look. It stays on this phone and is never sent anywhere. */
  person: z.enum(people).nullable(),
  color: z.enum(lookColors),
  officer: z.enum(officers),
});
export type Look = z.infer<typeof shape>;

const plain: Look = { person: null, color: 'blue', officer: 'man' };

/** How the app looks on this phone. */
export const useLook = create<Look>()(
  persist(() => plain, {
    name: 'kanakku.look',
    storage: createJSONStorage(() => localStorage),
    merge: (saved, current) => {
      const checked = shape.safeParse({ ...current, ...(saved as object) });
      return checked.success ? checked.data : current;
    },
  })
);

const changeLook = (change: Partial<Look>) => useLook.setState(change);

/** A woman gets the pink look and the woman officer. Either can be changed later in Profile. */
export const setPerson = (person: Look['person']) =>
  changeLook(
    person === 'WOMAN'
      ? { person, color: 'pink', officer: 'woman' }
      : { person, color: 'blue', officer: 'man' }
  );

export const forgetLook = () => useLook.setState(plain);
