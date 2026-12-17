import { useLocalSearchParams, useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Character } from '@/components/character';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { Stitch } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import { getRecord } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';
import { evidenceLabel } from '@/utils/evidence';

/** The end of adding money: what was saved, how well it is proven, and where to go next. */
export function Saved() {
  const { t } = useI18n();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { value: record } = useLoaded(
    useCallback((from: SQLiteDatabase) => getRecord(from, id), [id])
  );

  if (record === undefined) return null;
  if (record === null) {
    return (
      <StackScreen>
        <ThemedText>{t('notFound')}</ThemedText>
      </StackScreen>
    );
  }

  return (
    <StackScreen>
      <View style={styles.middle}>
        <Character pose="cheer" height={260} width={165} />
        <ThemedText variant="title" role="heading">
          {t('recordSaved')}
        </ThemedText>
        <Money
          variant="figure"
          sign={record.direction === 'IN' ? '+' : '−'}
          paise={record.amountPaise}
        />
        <ThemedText style={styles.centred}>{record.description}</ThemedText>
        <View style={styles.proof}>
          <Stitch status={record.evidenceStatus} height={28} />
          <ThemedText variant="small">{t(evidenceLabel(record.evidenceStatus))}</ThemedText>
        </View>
        <ThemedText variant="small" language="en">
          {record.publicId}
        </ThemedText>
      </View>
      <View style={styles.actions}>
        <Button
          title={t('viewReceipt')}
          onPress={() => router.push({ pathname: '/transaction/[id]/receipt', params: { id } })}
        />
        <Button
          variant="secondary"
          title={t('addAnother')}
          onPress={() =>
            router.replace({ pathname: '/add/cash', params: { direction: record.direction } })
          }
        />
        <Button
          variant="quiet"
          title={t('goActivity')}
          onPress={() => router.dismissTo('/activity')}
        />
      </View>
    </StackScreen>
  );
}

const styles = StyleSheet.create({
  middle: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg },
  proof: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  centred: { textAlign: 'center' },
  actions: { gap: spacing.sm },
});
