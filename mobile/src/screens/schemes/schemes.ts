import type { IconName } from '@/components/icon';
import type { Profile } from '@/profile/profile';

type Occupation = Profile['occupations'][number];

type Scheme = {
  key: 'eshram' | 'vishwakarma' | 'svanidhi' | 'mudra' | 'pmsby' | 'pmjjby' | 'apy';
  /** The official name, the same in every language. */
  name: string;
  icon: IconName;
  link: string;
  /** Empty when the work does not matter. */
  work: Occupation[];
  ages: [from: number, to: number] | null;
};

/** The day the rules below were last compared with what the government has published. */
export const CHECKED_ON = '2026-12-14';

export const schemes: Scheme[] = [
  {
    key: 'vishwakarma',
    name: 'PM Vishwakarma',
    icon: 'work',
    link: 'https://pmvishwakarma.gov.in',
    work: ['TAILOR'],
    ages: [18, 120],
  },
  {
    key: 'svanidhi',
    name: 'PM SVANidhi',
    icon: 'cash',
    link: 'https://pmsvanidhi.mohua.gov.in',
    work: ['VENDOR'],
    ages: [18, 120],
  },
  { key: 'eshram', name: 'e-Shram', icon: 'passport', link: 'https://eshram.gov.in', work: [], ages: [16, 59] },
  {
    key: 'mudra',
    name: 'PM Mudra Yojana',
    icon: 'bank',
    link: 'https://www.mudra.org.in',
    work: ['TAILOR', 'DAIRY', 'VENDOR', 'FREELANCER', 'TUTOR', 'SHG', 'OTHER_WORK'],
    ages: [18, 120],
  },
  { key: 'pmsby', name: 'PM Suraksha Bima (PMSBY)', icon: 'shield', link: 'https://www.jansuraksha.gov.in', work: [], ages: [18, 70] },
  { key: 'pmjjby', name: 'PM Jeevan Jyoti Bima (PMJJBY)', icon: 'shield', link: 'https://www.jansuraksha.gov.in', work: [], ages: [18, 50] },
  { key: 'apy', name: 'Atal Pension Yojana (APY)', icon: 'clock', link: 'https://www.jansuraksha.gov.in', work: [], ages: [18, 40] },
];

export type Match = { scheme: Scheme; because: Occupation | null; ageKnown: boolean };

/** Leaves out only what the worker's own answers rule out. Everything else is for them to check. */
export function matchSchemes(
  { occupations, birthYear }: Pick<Profile, 'occupations' | 'birthYear'>,
  year: number
): Match[] {
  const age = birthYear ? year - Number(birthYear) : null;
  return schemes
    .filter(
      ({ work, ages }) =>
        (work.length === 0 || work.some((one) => occupations.includes(one))) &&
        // Only the year of birth is known, so the age may be one less than this.
        (!ages || age === null || (age >= ages[0] && age - 1 <= ages[1]))
    )
    .map((scheme) => ({
      scheme,
      because: scheme.work.find((one) => occupations.includes(one)) ?? null,
      ageKnown: age !== null,
    }));
}
