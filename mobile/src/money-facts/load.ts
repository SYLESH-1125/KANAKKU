import type { SQLiteDatabase } from 'expo-sqlite';

import { listDues } from '@/db/dues';
import { listRecords } from '@/db/records';
import { keepScore } from '@/db/score-runs';
import { useFamily } from '@/profile/family';
import { profileProgress, useProfile } from '@/profile/profile';
import { toDay } from '@/utils/dates';

import { checkRecords } from './checks';
import { monthSoFar } from './compare';
import { finishedMonths } from './months';
import { scoreRecords } from './score';

/** Everything the money screens work out from the records on this phone. */
export async function loadFacts(db: SQLiteDatabase) {
  const today = toDay(new Date());
  const records = await listRecords(db);
  const family = useFamily.getState().members;
  const percent = profileProgress(useProfile.getState()).percent;
  const score = scoreRecords(records, percent, today, family);
  const dues = await listDues(db);
  return {
    today,
    records,
    family,
    score,
    change: await keepScore(db, score, today),
    earnedSoFar: monthSoFar(records, today).income.paise,
    flows: finishedMonths(records, today),
    checks: checkRecords(records),
    dues,
    lateDues: dues.filter(({ dueOn }) => dueOn !== null && dueOn < today).length,
  };
}

export type Facts = Awaited<ReturnType<typeof loadFacts>>;
