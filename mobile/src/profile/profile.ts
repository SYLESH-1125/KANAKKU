import 'expo-sqlite/localStorage/install';

import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { getSetting, saveSetting } from '@/utils/settings';

export const occupations = [
  'TAILOR',
  'DAIRY',
  'VENDOR',
  'FREELANCER',
  'TUTOR',
  'DELIVERY',
  'CONSTRUCTION',
  'SHG',
  'OTHER_WORK',
] as const;
export const incomeSources = ['CASH', 'UPI', 'BANK', 'PLATFORM', 'OTHER_SOURCE'] as const;
export const workAnswers = {
  experience: ['YEARS_0', 'YEARS_1', 'YEARS_5', 'YEARS_10'],
  workplace: ['AT_HOME', 'AT_SHOP', 'AT_BOTH'],
  earnings: ['REGULAR', 'SEASONAL'],
  orders: ['DAILY', 'WEEKLY', 'MONTHLY', 'IRREGULAR'],
  repeatCustomers: ['YES', 'NO'],
} as const;

const shape = z.object({
  /** False until the worker has been through, or skipped, the welcome. */
  welcomed: z.boolean(),
  name: z.string().max(60),
  birthYear: z.string().max(4),
  state: z.string().max(60),
  district: z.string().max(60),
  place: z.string().max(60),
  occupations: z.array(z.enum(occupations)),
  experience: z.enum(workAnswers.experience).nullable(),
  workplace: z.enum(workAnswers.workplace).nullable(),
  earnings: z.enum(workAnswers.earnings).nullable(),
  orders: z.enum(workAnswers.orders).nullable(),
  repeatCustomers: z.enum(workAnswers.repeatCustomers).nullable(),
  incomeSources: z.array(z.enum(incomeSources)),
  privacyReadAt: z.string().nullable(),
  /** When an answer last changed, so the newest copy wins between two phones. */
  updatedAt: z.string().nullable(),
});

export type Profile = z.infer<typeof shape>;

export const emptyProfile: Profile = {
  welcomed: false,
  name: '',
  birthYear: '',
  state: '',
  district: '',
  place: '',
  occupations: [],
  experience: null,
  workplace: null,
  earnings: null,
  orders: null,
  repeatCustomers: null,
  incomeSources: [],
  privacyReadAt: null,
  updatedAt: null,
};

/** Every answer is saved on this phone as it is given, so setup can stop and continue anywhere. */
export const useProfile = create<Profile>()(
  persist(() => emptyProfile, {
    name: 'kanakku.profile',
    storage: createJSONStorage(() => localStorage),
    merge: (saved, current) => {
      // The first version of the app asked only for a name.
      const known = { ...current, name: getSetting('workerName') ?? '', ...(saved as object) };
      const checked = shape.safeParse(known);
      if (!checked.success) return current;
      // Answers given before accounts existed have no time yet.
      const updatedAt =
        checked.data.updatedAt ?? (checked.data.name ? new Date().toISOString() : null);
      return { ...checked.data, updatedAt };
    },
  })
);

export const updateProfile = (change: Partial<Profile>) =>
  useProfile.setState({ updatedAt: new Date().toISOString(), ...change });

/** Ends the welcome. This is about the phone, not the worker, so it is not an answer. */
export const endWelcome = () => useProfile.setState({ welcomed: true });

type Answers = Omit<Profile, 'welcomed' | 'updatedAt'>;
export type ProfileCopy = { data: Answers; updatedAt: string };

export function profileToSend(): ProfileCopy | null {
  const { updatedAt, ...profile } = useProfile.getState();
  if (!updatedAt) return null;
  const { welcomed: _, ...data } = profile;
  return { data, updatedAt };
}

/** Takes the newer answers from the worker's account. */
export function storeProfile({ data, updatedAt }: ProfileCopy): void {
  const checked = shape.safeParse({ ...useProfile.getState(), ...data, updatedAt });
  if (checked.success) useProfile.setState(checked.data);
}

/** Replace device profile with the authenticated worker's server identity before synchronization. */
export function restoreAuthenticatedProfile(data: unknown, updatedAt: string | null): Profile {
  const checked = shape.parse({ ...emptyProfile, ...(typeof data === 'object' && data !== null ? data : {}), updatedAt, welcomed: false });
  useProfile.setState(checked);
  return checked;
}

export function forgetProfile(): void {
  // The name typed in the first version of the app must not come back for the next person.
  saveSetting('workerName', '');
  useProfile.setState(emptyProfile);
}

/** The parts of setup that count towards a complete profile, in the order they are asked. */
export const sections = ['details', 'occupation', 'work', 'sources', 'privacy'] as const;
export type Section = (typeof sections)[number];

const complete: Record<Section, (profile: Profile) => boolean> = {
  details: (p) => p.name.trim() !== '' && p.state !== '',
  occupation: (p) => p.occupations.length > 0,
  work: (p) =>
    [p.experience, p.workplace, p.earnings, p.orders, p.repeatCustomers].every(Boolean),
  sources: (p) => p.incomeSources.length > 0,
  privacy: (p) => p.privacyReadAt !== null,
};

export function profileProgress(profile: Profile): { percent: number; next: Section | null } {
  const missing = sections.filter((section) => !complete[section](profile));
  return {
    percent: Math.round(((sections.length - missing.length) / sections.length) * 100),
    next: missing[0] ?? null,
  };
}
