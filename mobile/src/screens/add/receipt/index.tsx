import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { ReceiptNotRead, readReceipt, type ReadProblem, type ReceiptReading } from '@/api/receipts';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { UploadBox, uploadWays, type UploadWay } from '@/components/upload-box';
import { attachReceipt, findSamePayment, findSavedReceipt } from '@/db/receipts';
import type { MoneyRecord } from '@/db/records';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { openChosen, type ChosenFile } from '@/utils/chosen-file';
import { keepReceipt } from '@/utils/receipt-file';

import { CheckReading } from './check-reading';
import { SamePayment } from './same-payment';

const problems: Record<ReadProblem, MessageKey> = {
  OFFLINE: 'receiptOffline',
  BUSY: 'receiptBusy',
  UNREADABLE_FILE: 'receiptUnreadable',
  TOO_MANY_PAGES: 'receiptTooLong',
  TOO_LARGE: 'receiptTooLarge',
};

type Step =
  | { at: 'choose'; problem?: MessageKey; retry?: ChosenFile }
  | { at: 'reading' }
  | { at: 'saved'; id: string }
  | { at: 'same'; file: ChosenFile; reading: ReceiptReading; record: MoneyRecord }
  | { at: 'check'; file: ChosenFile; reading: ReceiptReading };

export function AddReceipt() {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: 'choose' });
  // Add already asked where the receipt is, so it opens by itself, once.
  const { from } = useLocalSearchParams<{ from?: string }>();
  const opened = useRef(false);
  const openChosenWay = useEffectEvent(() => {
    const way = uploadWays.find((one) => one === from);
    if (!way || opened.current) return;
    opened.current = true;
    choose(way);
  });
  useEffect(() => openChosenWay(), []);

  const openRecord = (id: string) =>
    router.replace({ pathname: '/transaction/[id]', params: { id } });

  async function choose(way: UploadWay) {
    if (way === 'files') return choosePdf();
    if (way === 'camera') {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return setStep({ at: 'choose', problem: 'cameraDenied' });
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'] };
    const picked =
      way === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (!picked.canceled) await open(picked.assets[0].uri);
  }

  async function choosePdf() {
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' });
    if (!picked.canceled) await open(picked.assets[0].uri);
  }

  async function open(uri: string) {
    setStep({ at: 'reading' });
    const file = await openChosen(uri).catch(() => null);
    if (file === null) return setStep({ at: 'choose', problem: 'receiptUnreadable' });
    if (file === 'TOO_LARGE') return setStep({ at: 'choose', problem: 'receiptTooLarge' });
    await read(file);
  }

  async function read(file: ChosenFile) {
    setStep({ at: 'reading' });
    try {
      const { fingerprint } = file;
      const sameFile = await findSavedReceipt(db, { fingerprint, reference: null });
      if (sameFile) return setStep({ at: 'saved', id: sameFile });

      const reading = await readReceipt(file.bytes);
      if (reading.outcome === 'FAILED') return setStep({ at: 'choose', problem: 'paymentFailed' });
      if (reading.outcome === 'PENDING') return setStep({ at: 'choose', problem: 'paymentPending' });

      const saved = await findSavedReceipt(db, { fingerprint, reference: reading.reference });
      if (saved) return setStep({ at: 'saved', id: saved });
      const [record] = await findSamePayment(db, reading);
      setStep(record ? { at: 'same', file, reading, record } : { at: 'check', file, reading });
    } catch (error) {
      const problem = error instanceof ReceiptNotRead ? error.problem : 'UNREADABLE_FILE';
      const worthRetrying = problem === 'OFFLINE' || problem === 'BUSY';
      setStep({
        at: 'choose',
        problem: problems[problem],
        retry: worthRetrying ? file : undefined,
      });
    }
  }

  if (step.at === 'reading') {
    return (
      <StackScreen>
        <View style={styles.reading} aria-live="polite">
          <ActivityIndicator size="large" color={colors.brand} />
          <ThemedText style={styles.centred}>{t('readingReceipt')}</ThemedText>
        </View>
      </StackScreen>
    );
  }

  if (step.at === 'saved') {
    return (
      <StackScreen>
        <View>
          <ThemedText variant="title" role="heading">
            {t('alreadySaved')}
          </ThemedText>
          <ThemedText>{t('alreadySavedHint')}</ThemedText>
        </View>
        <Button title={t('openRecord')} onPress={() => openRecord(step.id)} />
      </StackScreen>
    );
  }

  if (step.at === 'same') {
    const { file, reading, record } = step;
    return (
      <StackScreen>
        <SamePayment
          record={record}
          onSame={async () => {
            await keepReceipt(file.name, file.bytes);
            const receipt = { fingerprint: file.fingerprint, fileName: file.name, reading };
            await attachReceipt(db, record.id, receipt, reading.method);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            openRecord(record.id);
          }}
          onDifferent={() => setStep({ at: 'check', file, reading })}
        />
      </StackScreen>
    );
  }

  if (step.at === 'check') {
    return (
      <StackScreen>
        <CheckReading file={step.file} reading={step.reading} onSaved={openRecord} />
      </StackScreen>
    );
  }

  const { problem, retry } = step;
  return (
    <StackScreen>
      <UploadBox problem={problem} onChoose={choose} />
      {problem ? (
        <View style={styles.actions}>
          {retry ? <Button title={t('tryReading')} onPress={() => read(retry)} /> : null}
          {problem === 'receiptOffline' ? (
            <Button
              variant="secondary"
              title={t('typeInstead')}
              onPress={() => router.replace({ pathname: '/add/cash', params: { direction: 'IN' } })}
            />
          ) : null}
        </View>
      ) : null}
      <View style={styles.actions}>
        <ThemedText variant="heading" role="heading">
          {t('canRead')}
        </ThemedText>
        <View style={styles.documents}>
          {documents.map(({ icon, name }) => (
            <View key={name} style={styles.document}>
              <Icon name={icon} size={32} />
              <ThemedText variant="small" style={styles.documentName}>
                {t(name)}
              </ThemedText>
            </View>
          ))}
        </View>
      </View>
      <ThemedText variant="small">{t('receiptIntro')}</ThemedText>
      <ThemedText variant="small">{t('receiptPrivacy')}</ThemedText>
    </StackScreen>
  );
}

const documents = [
  { icon: 'receipt', name: 'docUpi' },
  { icon: 'bank', name: 'docBank' },
  { icon: 'file', name: 'docPdf' },
] as const;

const useStyles = makeStyles((colors) => ({
  reading: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xxl },
  centred: { textAlign: 'center' },
  documents: { flexDirection: 'row', gap: spacing.sm },
  document: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  documentName: { color: colors.ink, textAlign: 'center' },
  actions: { gap: spacing.sm },
}));
