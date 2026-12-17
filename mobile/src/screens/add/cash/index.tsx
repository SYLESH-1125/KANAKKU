import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { RecordForm } from '@/components/record-form';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { addRecord, recentDescriptions, type Direction, type RecordDetails } from '@/db/records';
import { dropDraft, isStarted, useDrafts } from '@/drafts/entry-draft';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';
import { getSetting, saveSetting } from '@/utils/settings';

import { useOpenAfterSave } from '../after-save';
import { Step } from '../steps';
import { stepsFor } from '../steps/steps';

/**
 * Writing down money by hand: step by step, or on one page for those who do it every day. The
 * phone remembers which the worker used last.
 */
export function AddCash() {
  const { t } = useI18n();
  const router = useRouter();
  const direction = useLocalSearchParams<{ direction: string }>().direction === 'OUT' ? 'OUT' : 'IN';
  const draft = useDrafts((drafts) => drafts[direction]);
  const [style, setStyle] = useState(() =>
    getSetting('entryStyle') === 'ONE_PAGE' ? 'ONE_PAGE' : 'STEPS'
  );
  // Asked once, when the screen opens. Typing here must not bring the question up.
  const [asking, setAsking] = useState(() => isStarted(draft) && draft.step !== '');

  function change(next: 'ONE_PAGE' | 'STEPS') {
    setStyle(next);
    saveSetting('entryStyle', next);
  }

  if (asking && isStarted(draft)) {
    return (
      <StackScreen>
        <View>
          <ThemedText variant="title" role="heading">
            {t('unfinished')}
          </ThemedText>
          <ThemedText variant="heading">
            {[draft.description.trim(), draft.amount.trim() && `₹${draft.amount.trim()}`]
              .filter(Boolean)
              .join(', ') || draft.customerName}
          </ThemedText>
        </View>
        <View style={styles.actions}>
          <Button
            title={t('continueEntry')}
            onPress={() => {
              setAsking(false);
              router.push({
                pathname: '/add/steps/[step]',
                params: { step: draft.step, direction },
              });
            }}
          />
          <Button
            variant="danger"
            title={t('startAgain')}
            onPress={() => {
              dropDraft(direction);
              setAsking(false);
            }}
          />
          <ThemedText variant="small">{t('startAgainAsk')}</ThemedText>
        </View>
      </StackScreen>
    );
  }

  if (style === 'STEPS') {
    return (
      <Step direction={direction} step={stepsFor[direction][0]}>
        <Button variant="quiet" title={t('onePage')} onPress={() => change('ONE_PAGE')} />
      </Step>
    );
  }
  return <OnePage direction={direction} onSteps={() => change('STEPS')} />;
}

function OnePage({ direction, onSteps }: { direction: Direction; onSteps: () => void }) {
  const { t } = useI18n();
  const db = useSQLiteContext();
  const openAfterSave = useOpenAfterSave();
  const [id] = useState(() => Crypto.randomUUID());
  const { value: suggestions } = useLoaded(
    useCallback((from: SQLiteDatabase) => recentDescriptions(from, direction), [direction])
  );

  async function save(details: RecordDetails) {
    await addRecord(db, { id, direction, details });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    openAfterSave(id, direction, details);
  }

  return (
    <StackScreen>
      <RecordForm
        direction={direction}
        suggestions={suggestions}
        saveLabel={t('save')}
        onSave={save}
      />
      <Button variant="quiet" title={t('stepByStep')} onPress={onSteps} />
    </StackScreen>
  );
}

const styles = StyleSheet.create({ actions: { gap: spacing.md } });
