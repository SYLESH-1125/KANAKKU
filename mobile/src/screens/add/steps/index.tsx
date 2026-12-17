import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Progress } from '@/components/progress';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { addRecord, type Direction } from '@/db/records';
import {
  changeDraft,
  draftDetails,
  draftProblems,
  dropDraft,
  newDraft,
  useDrafts,
  type Draft,
} from '@/drafts/entry-draft';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

import { useOpenAfterSave } from '../after-save';
import { BillStep } from './bill-step';
import { CategoryStep, CustomerStep, MethodStep, PaymentStep, SpendStep, WorkStep } from './fields';
import { Review } from './review';
import { problemsIn, stepsFor, stepTitles, type StepName } from './steps';

/** The route for every step after the first. */
export function LaterStep() {
  const params = useLocalSearchParams<{ step: string; direction: string; only?: string }>();
  const direction = params.direction === 'OUT' ? 'OUT' : 'IN';
  const step = (stepsFor[direction] as readonly string[]).includes(params.step)
    ? (params.step as StepName)
    : stepsFor[direction][0];
  return <Step direction={direction} step={step} only={params.only !== undefined} />;
}

type Props = {
  direction: Direction;
  step: StepName;
  /** Opened from the review to change one thing, so it goes straight back there. */
  only?: boolean;
  children?: React.ReactNode;
};

export function Step({ direction, step, only = false, children }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const openAfterSave = useOpenAfterSave();
  const [blank] = useState(() => newDraft(direction));
  const draft = useDrafts((drafts) => drafts[direction]) ?? blank;
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready');

  const names: readonly StepName[] = stepsFor[direction];
  const number = names.indexOf(step) + 1;
  const wrong = draftProblems(draft).filter((problem) => problemsIn[step]?.includes(problem));
  const problems = tried ? wrong : [];
  const change = (next: Partial<Draft>) => changeDraft(direction, next);

  function next() {
    if (wrong.length > 0) return setTried(true);
    if (only) return router.back();
    const following = names[number];
    change({ step: following });
    router.push({ pathname: '/add/steps/[step]', params: { step: following, direction } });
  }

  async function save() {
    const details = draftDetails(draft);
    if (!details) return setTried(true);
    setState('saving');
    try {
      await addRecord(db, { id: draft.id, direction, details, bill: draft.bill });
    } catch {
      return setState('failed');
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    openAfterSave(draft.id, direction, details);
    dropDraft(direction);
  }

  const props = { draft, change, problems };
  return (
    <StackScreen>
      <View style={styles.top}>
        {only ? null : (
          <>
            <ThemedText variant="small">
              {t('stepOf').replace('{n}', String(number)).replace('{total}', String(names.length))}
            </ThemedText>
            <Progress
              percent={(number / names.length) * 100}
              label={t(direction === 'IN' ? 'moneyIn' : 'moneyOut')}
            />
          </>
        )}
        <ThemedText variant="title" role="heading">
          {t(stepTitles[step])}
        </ThemedText>
      </View>

      {step === 'method' ? <MethodStep {...props} /> : null}
      {step === 'work' ? <WorkStep {...props} /> : null}
      {step === 'customer' ? <CustomerStep {...props} /> : null}
      {step === 'payment' ? <PaymentStep {...props} /> : null}
      {step === 'category' ? <CategoryStep {...props} /> : null}
      {step === 'spend' ? <SpendStep {...props} /> : null}
      {step === 'bill' ? <BillStep {...props} /> : null}
      {step === 'review' ? <Review direction={direction} draft={draft} /> : null}

      <View style={styles.actions}>
        {state === 'failed' || problems.length > 0 ? (
          <ThemedText role="alert" style={styles.problem}>
            {t(state === 'failed' ? 'saveFailed' : step === 'review' ? problems[0] : 'fixFirst')}
          </ThemedText>
        ) : null}
        {step === 'review' ? (
          <Button title={t('confirmSave')} loading={state === 'saving'} onPress={save} />
        ) : (
          <Button
            title={t(only ? 'done' : step === 'bill' && !draft.bill ? 'skip' : 'next')}
            onPress={next}
          />
        )}
        {number > 1 && !only ? (
          <Button
            variant="quiet"
            title={t('back')}
            disabled={state === 'saving'}
            onPress={() => router.back()}
          />
        ) : null}
        {children}
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { gap: spacing.sm },
  actions: { gap: spacing.sm },
  problem: { color: colors.disputed },
}));
