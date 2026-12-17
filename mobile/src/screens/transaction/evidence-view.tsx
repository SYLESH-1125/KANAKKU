import { useLocalSearchParams, useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Card } from '@/components/card';
import { LinkRow } from '@/components/link-row';
import { RecordRow } from '@/components/record-row';
import { StackScreen } from '@/components/screen';
import { Stitch } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import { getEvidence, type Check, type PointKey, type Result } from '@/db/evidence';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, spacing, useColors, type Colors } from '@/theme';
import { evidenceLabel, evidenceReason } from '@/utils/evidence';

const names: Record<Check['key'], MessageKey> = {
  worker: 'checkWorker',
  customer: 'checkCustomer',
  digital: 'checkDigital',
  document: 'checkDocument',
  field: 'checkField',
  duplicate: 'checkDuplicate',
};

const points: Record<PointKey, MessageKey> = {
  workDone: 'pointWorkDone',
  amountRight: 'pointAmountRight',
  paid: 'pointPaid',
  paidAmount: 'pointPaidAmount',
  receiptSuccess: 'pointSuccess',
  receiptReference: 'pointReference',
  receiptAmount: 'pointAmount',
  receiptDate: 'pointDate',
  receiptMethod: 'pointMethod',
};

const results: Record<Result, MessageKey> = {
  YES: 'resultYes',
  NO: 'resultNo',
  OLD: 'resultOld',
  MISSING: 'resultMissing',
};

/** A few checks read better in their own words than as "supports" or "does not match". */
function resultText({ key, result }: Check): MessageKey {
  if (key === 'duplicate') return result === 'YES' ? 'duplicateNone' : 'duplicateFound';
  if (key === 'document' && result === 'YES') return 'documentKept';
  if (key === 'field') return 'fieldMissing';
  return results[result];
}

/** What KANAKKU compared to decide how strong a record is, in words a worker can repeat. */
export function EvidenceView() {
  const styles = useStyles();
  const { t } = useI18n();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { value } = useLoaded(useCallback((from: SQLiteDatabase) => getEvidence(from, id), [id]));

  if (value === undefined) return null;
  if (value === null) {
    return (
      <StackScreen>
        <ThemedText>{t('notFound')}</ThemedText>
      </StackScreen>
    );
  }

  const { record, acknowledgements, checks, twins } = value;
  // Only income has a customer to ask or work to visit.
  const shown =
    record.direction === 'IN'
      ? checks
      : checks.filter(({ key }) => key !== 'customer' && key !== 'field');
  return (
    <StackScreen>
      <Card style={styles.status}>
        <Stitch status={record.evidenceStatus} height={96} />
        <View style={styles.words}>
          <ThemedText variant="heading" role="heading">
            {t(evidenceLabel(record.evidenceStatus))}
          </ThemedText>
          <ThemedText>{t(evidenceReason(record, acknowledgements))}</ThemedText>
        </View>
      </Card>

      <Card style={styles.checks}>
        <ThemedText variant="heading" role="heading">
          {t('whatChecked')}
        </ThemedText>
        {shown.map((check) => (
          <View key={check.key} style={styles.check}>
            {/* Two equal payments on one day are common, so this asks for a look, not a correction. */}
            <Mark
              result={check.key === 'duplicate' && check.result === 'NO' ? 'OLD' : check.result}
            />
            <View style={styles.words}>
              <ThemedText variant="bodyStrong">{t(names[check.key])}</ThemedText>
              <ThemedText variant="small">{t(resultText(check))}</ThemedText>
              {check.points.map(({ key, ok }) => (
                <View key={key} style={styles.point}>
                  <ThemedText variant="small" style={styles.words}>
                    {t(points[key])}
                  </ThemedText>
                  <ThemedText variant="small" style={ok ? styles.good : styles.bad}>
                    {t(ok ? 'matched' : 'notMatched')}
                  </ThemedText>
                </View>
              ))}
              {check.key === 'duplicate'
                ? twins.map((twin) => <RecordRow key={twin.id} record={twin} />)
                : null}
            </View>
          </View>
        ))}
      </Card>

      <LinkRow icon="shield" title={t('proofTitle')} onPress={() => router.push('/proof')} />
    </StackScreen>
  );
}

const marks: Record<Result, { path: string; color: keyof Colors }> = {
  YES: { path: 'M5 13L10 18L19 7', color: 'digital' },
  NO: { path: 'M6 6L18 18M18 6L6 18', color: 'disputed' },
  OLD: { path: 'M12 5V13M12 18V18.5', color: 'declared' },
  MISSING: { path: 'M6 12H18', color: 'unclear' },
};

/** Each result has its own shape, and its words beside it, so it is never read by colour alone. */
function Mark({ result }: { result: Result }) {
  const colors = useColors();
  const styles = useStyles();
  const { path, color } = marks[result];
  return (
    <Svg width={24} height={24} aria-hidden style={styles.mark}>
      <Path d={path} stroke={colors[color]} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

const useStyles = makeStyles((colors) => ({
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
  checks: { gap: spacing.md },
  check: { flexDirection: 'row', gap: spacing.md },
  mark: { marginTop: 2 },
  point: { flexDirection: 'row', gap: spacing.md },
  good: { color: colors.digital },
  bad: { color: colors.disputed },
}));
