import { useLocalSearchParams } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Button } from '@/components/button';
import { Detail } from '@/components/detail';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { Stitch } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import { getHistory, getRecord } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { useProfile } from '@/profile/profile';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { receiptContent, shareReceipt } from './receipt';

async function load(db: SQLiteDatabase, id: string) {
  const record = await getRecord(db, id);
  return record && { record, acknowledgement: (await getHistory(db, id)).acknowledgements[0] };
}

/** The receipt as it will look on paper, so the worker sees it before sharing it. */
export function Receipt() {
  const colors = useColors();
  const styles = useStyles();
  const i18n = useI18n();
  const { t } = i18n;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { value } = useLoaded(useCallback((from: SQLiteDatabase) => load(from, id), [id]));
  const workerName = useProfile((profile) => profile.name.trim());
  const [state, setState] = useState<'ready' | 'working' | 'failed'>('ready');

  if (value === undefined) return null;
  if (value === null) {
    return (
      <StackScreen>
        <ThemedText>{t('notFound')}</ThemedText>
      </StackScreen>
    );
  }

  const receipt = { ...value, workerName };
  const { rows, proof, signature } = receiptContent(receipt, i18n);
  const { record } = value;

  async function share() {
    setState('working');
    try {
      await shareReceipt(receipt, i18n);
      setState('ready');
    } catch {
      setState('failed');
    }
  }

  return (
    <StackScreen>
      <View style={styles.paper}>
        <ThemedText variant="bodyStrong" style={styles.name}>
          KANAKKU {t('receipt')}
        </ThemedText>
        {record.cancelled ? <ThemedText variant="bodyStrong">{t('cancelled')}</ThemedText> : null}
        <Money variant="figure" paise={record.amountPaise} />
        <View>
          {rows.map(([label, value]) => (
            <Detail key={label} label={t(label)} value={value} />
          ))}
        </View>
        <View style={styles.proof}>
          <Stitch status={record.evidenceStatus} height={72} />
          <View style={styles.words}>
            {proof.map((line, index) => (
              <ThemedText key={line} variant={index === 0 ? 'bodyStrong' : 'small'}>
                {line}
              </ThemedText>
            ))}
          </View>
        </View>
        {signature ? (
          <Svg
            viewBox={`0 0 ${signature.width} ${signature.height}`}
            height={88}
            width="70%"
            aria-label={t('bySignature')}>
            <Path
              d={signature.path}
              stroke={colors.ink}
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
            />
          </Svg>
        ) : null}
        <ThemedText variant="small">{t('receiptNote')}</ThemedText>
      </View>
      {state === 'failed' ? (
        <ThemedText role="alert" style={styles.problem}>
          {t('receiptFailed')}
        </ThemedText>
      ) : null}
      <Button title={t('downloadReceipt')} loading={state === 'working'} onPress={share} />
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  paper: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.paper,
  },
  name: { color: colors.brand },
  proof: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
  problem: { color: colors.disputed },
}));
