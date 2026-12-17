import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Detail } from '@/components/detail';
import { KeptFile } from '@/components/kept-file';
import { LinkRow } from '@/components/link-row';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { SendLink } from '@/components/send-link';
import { Stitch } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import { getHistory, getRecord, setCancelled } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { evidenceLabel, evidenceReason } from '@/utils/evidence';

import { History } from './history';

async function load(db: SQLiteDatabase, id: string) {
  const record = await getRecord(db, id);
  return record && { record, ...(await getHistory(db, id)) };
}

export function Transaction() {
  const styles = useStyles();
  const { t, formatDay, formatTime } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { value, reload } = useLoaded(useCallback((from: SQLiteDatabase) => load(from, id), [id]));
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState(false);

  if (value === undefined) return null;
  if (value === null) {
    return (
      <StackScreen>
        <ThemedText>{t('notFound')}</ThemedText>
      </StackScreen>
    );
  }

  const { record, versions, acknowledgements } = value;
  const { cancelled } = record;
  const incoming = record.direction === 'IN';
  const canAsk =
    incoming &&
    !record.cancelled &&
    record.evidenceStatus !== 'CUSTOMER_CORROBORATED' &&
    !(record.evidenceStatus === 'DIGITALLY_RECORDED' && acknowledgements.length > 0);

  async function toggleCancelled() {
    setWorking(true);
    setProblem(false);
    try {
      await setCancelled(db, id, !cancelled);
      await reload();
    } catch {
      setProblem(true);
    }
    setWorking(false);
  }

  return (
    <StackScreen>
      <Card tone={incoming && !record.cancelled ? 'lime' : 'plain'} style={styles.top}>
        <ThemedText>{t(incoming ? 'moneyIn' : 'moneyOut')}</ThemedText>
        <Money
          variant="figure"
          paise={record.amountPaise}
          style={record.cancelled && styles.struck}
        />
        {record.cancelled ? <ThemedText variant="bodyStrong">{t('cancelled')}</ThemedText> : null}
        <ThemedText variant="heading">{record.description}</ThemedText>
      </Card>

      <Card style={styles.proof}>
        <Stitch status={record.evidenceStatus} height={80} />
        <View style={styles.words}>
          <ThemedText variant="bodyStrong">{t(evidenceLabel(record.evidenceStatus))}</ThemedText>
          <ThemedText variant="small">{t(evidenceReason(record, acknowledgements))}</ThemedText>
        </View>
      </Card>

      <View style={styles.actions}>
        {canAsk ? (
          <Button
            title={t('askCustomer')}
            onPress={() =>
              router.push({ pathname: '/transaction/[id]/acknowledge', params: { id } })
            }
          />
        ) : null}
        {canAsk ? <SendLink id={id} /> : null}
        <Button
          variant={canAsk ? 'secondary' : 'primary'}
          title={t('viewReceipt')}
          onPress={() => router.push({ pathname: '/transaction/[id]/receipt', params: { id } })}
        />
        <LinkRow
          icon="shield"
          title={t('evidenceTitle')}
          value={t('seeEvidence')}
          onPress={() => router.push({ pathname: '/transaction/[id]/evidence', params: { id } })}
        />
      </View>

      <Card style={styles.facts}>
        <Detail label={t('date')} value={formatDay(record.occurredOn)} />
        <Detail label={t('howPaid')} value={t(record.paymentMethod)} />
        <Detail label={t('kindOfMoney')} value={t(record.category)} />
        {record.customerName ? (
          <Detail label={t(incoming ? 'customer' : 'recipient')} value={record.customerName} />
        ) : null}
        {record.customerPhone ? <Detail label={t('phone')} value={record.customerPhone} language="en" /> : null}
        {record.workType ? (
          <Detail label={t('workTypeLabel')} value={t(record.workType as MessageKey)} />
        ) : null}
        {record.orderedOn ? (
          <Detail label={t('orderDay')} value={formatDay(record.orderedOn)} />
        ) : null}
        {record.completedOn ? (
          <Detail label={t('doneDay')} value={formatDay(record.completedOn)} />
        ) : null}
        {record.partPayment ? <Detail label={t('paymentPart')} value={t('partPayment')} /> : null}
        {record.notes ? <Detail label={t('notesLabel')} value={record.notes} /> : null}
        <Detail label={t('source')} value={t(record.source)} />
        {record.receiptReference ? (
          <Detail label={t('bankReference')} value={record.receiptReference} language="en" />
        ) : null}
        <Detail label={t('recordNumber')} value={record.publicId} language="en" />
        <Detail label={t('savedOnPhone')} value={formatTime(record.recordedAt)} />
      </Card>

      {record.receiptFile ? <KeptFile title="receiptTitle" fileName={record.receiptFile} /> : null}
      {record.billFile ? <KeptFile title="billTitle" fileName={record.billFile} /> : null}

      <History versions={versions} acknowledgements={acknowledgements} />

      <View style={styles.actions}>
        <ThemedText variant="heading" role="heading">
          {t('somethingWrong')}
        </ThemedText>
        {problem ? (
          <ThemedText role="alert" style={styles.problem}>
            {t('saveFailed')}
          </ThemedText>
        ) : null}
        {record.cancelled ? null : (
          <Button
            variant="quiet"
            title={t('correct')}
            onPress={() => router.push({ pathname: '/transaction/[id]/correct', params: { id } })}
          />
        )}
        <Button
          variant={record.cancelled ? 'secondary' : 'danger'}
          title={t(record.cancelled ? 'restoreRecord' : 'cancelRecord')}
          disabled={working}
          onPress={toggleCancelled}
        />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  struck: { textDecorationLine: 'line-through', color: colors.inkSoft },
  top: { gap: 0 },
  facts: { gap: 0 },
  proof: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
  actions: { gap: spacing.sm },
  problem: { color: colors.disputed },
}));
