import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import type { ReceiptReading } from '@/api/receipts';
import { Choices } from '@/components/choices';
import { Detail } from '@/components/detail';
import { RecordForm } from '@/components/record-form';
import { ThemedText } from '@/components/themed-text';
import { addRecord, type Direction, type RecordDetails } from '@/db/records';
import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';
import type { ChosenFile } from '@/utils/chosen-file';
import { keepReceipt } from '@/utils/receipt-file';

type Props = { file: ChosenFile; reading: ReceiptReading; onSaved: (id: string) => void };

/** The worker checks the reading against the receipt. Nothing is saved until they do. */
export function CheckReading({ file, reading, onSaved }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const [id] = useState(() => Crypto.randomUUID());
  // A "Paid to" receipt may be the worker's spending or a customer's screenshot, so it is asked.
  const [direction, setDirection] = useState<Direction | null>(reading.received ? 'IN' : null);
  const { amountPaise, paidOn, reference, outcome, method } = reading;
  const clear =
    amountPaise !== null && paidOn !== null && reference !== null && outcome === 'SUCCESS';

  async function save(details: RecordDetails) {
    if (!direction) return;
    await keepReceipt(file.name, file.bytes);
    const receipt = { fingerprint: file.fingerprint, fileName: file.name, reading };
    await addRecord(db, { id, direction, details, receipt });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSaved(id);
  }

  return (
    <>
      <View style={styles.group}>
        <ThemedText variant="title" role="heading">
          {t('checkReading')}
        </ThemedText>
        <ThemedText>{t(clear ? 'readWell' : 'readPoorly')}</ThemedText>
      </View>
      {file.name.endsWith('.pdf') ? null : (
        <Image
          source={{ uri: file.uri }}
          contentFit="contain"
          alt={t('receiptTitle')}
          style={styles.picture}
        />
      )}
      {reference ? <Detail label={t('bankReference')} value={reference} language="en" /> : null}
      <Choices
        label={t('whoseMoney')}
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'IN', label: t('cameToMe') },
          { value: 'OUT', label: t('iPaid') },
        ]}
      />
      {direction ? (
        <RecordForm
          key={direction}
          direction={direction}
          askCategory
          fromReceipt={[
            ...(method ? (['paymentMethod'] as const) : []),
            ...(paidOn ? (['occurredOn'] as const) : []),
          ]}
          initial={{
            amountPaise: amountPaise ?? undefined,
            occurredOn: paidOn ?? undefined,
            paymentMethod: method,
            customerName: direction === 'IN' ? reading.payer : reading.payee,
          }}
          saveLabel={t('save')}
          onSave={save}
        />
      ) : null}
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.xs },
  picture: { height: 280, borderRadius: radius.md, backgroundColor: colors.brandSoft },
}));
