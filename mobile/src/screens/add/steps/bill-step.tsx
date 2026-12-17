import * as ImagePicker from 'expo-image-picker';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { KeptFile } from '@/components/kept-file';
import { ThemedText } from '@/components/themed-text';
import { isFileUsed } from '@/db/records';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { openChosen } from '@/utils/chosen-file';
import { keepReceipt } from '@/utils/receipt-file';

import type { StepProps } from './steps';

/** An optional photo of the bill. It stays on the phone and is never sent to the server. */
export function BillStep({ draft, change }: StepProps) {
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [opening, setOpening] = useState(false);

  async function choose() {
    setProblem(null);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
    if (picked.canceled) return;
    setOpening(true);
    try {
      const file = await openChosen(picked.assets[0].uri);
      if (file === null) setProblem('receiptUnreadable');
      else if (file === 'TOO_LARGE') setProblem('receiptTooLarge');
      else if (await isFileUsed(db, file.fingerprint)) setProblem('billUsed');
      else {
        await keepReceipt(file.name, file.bytes);
        change({ bill: { fingerprint: file.fingerprint, fileName: file.name } });
      }
    } catch {
      setProblem('receiptUnreadable');
    }
    setOpening(false);
  }

  return (
    <View style={styles.group}>
      <ThemedText>{t('billHint')}</ThemedText>
      {draft.bill ? (
        <>
          <KeptFile key={draft.bill.fileName} title="billTitle" fileName={draft.bill.fileName} />
          <Button variant="quiet" title={t('removeBill')} onPress={() => change({ bill: null })} />
        </>
      ) : (
        <Button variant="secondary" title={t('chooseBill')} loading={opening} onPress={choose} />
      )}
      {problem ? (
        <ThemedText role="alert" style={styles.problem}>
          {t(problem)}
        </ThemedText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.md },
  problem: { color: colors.disputed },
}));
