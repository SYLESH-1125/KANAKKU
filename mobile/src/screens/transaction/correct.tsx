import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

import { Field } from '@/components/field';
import { RecordForm } from '@/components/record-form';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { correctRecord, getRecord, type RecordDetails } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';

export function CorrectTransaction() {
  const { t } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { value: record } = useLoaded(
    useCallback((from: SQLiteDatabase) => getRecord(from, id), [id])
  );
  const [reason, setReason] = useState('');

  if (record === undefined) return null;

  async function save(details: RecordDetails) {
    // The form shows only the main details. The others stay as they were.
    await correctRecord(db, id, { ...record, ...details }, reason.trim() || null);
    router.back();
  }

  return (
    <StackScreen>
      {record === null ? (
        <ThemedText>{t('notFound')}</ThemedText>
      ) : (
        <RecordForm
          direction={record.direction}
          initial={record}
          saveLabel={t('saveCorrection')}
          onSave={save}>
          <Field
            label={t('correctReason')}
            hint={t('correctNote')}
            value={reason}
            onChangeText={setReason}
            maxLength={120}
          />
        </RecordForm>
      )}
    </StackScreen>
  );
}
