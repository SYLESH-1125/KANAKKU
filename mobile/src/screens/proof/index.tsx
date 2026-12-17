import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { Stitch, type EvidenceStatus } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import { useI18n, type MessageKey } from '@/i18n';
import { spacing } from '@/theme';

const proofs: { status: EvidenceStatus; label: MessageKey; hint: MessageKey }[] = [
  { status: 'WORKER_DECLARED', label: 'proofDeclared', hint: 'proofDeclaredHint' },
  { status: 'CUSTOMER_CORROBORATED', label: 'proofCustomer', hint: 'proofCustomerHint' },
  { status: 'DIGITALLY_RECORDED', label: 'proofDigital', hint: 'proofDigitalHint' },
  { status: 'FIELD_CORROBORATED', label: 'proofField', hint: 'proofFieldHint' },
];

/** What each stitch means. */
export function Proof() {
  const { t } = useI18n();
  return (
    <StackScreen>
      <ThemedText>{t('proofIntro')}</ThemedText>
      {proofs.map(({ status, label, hint }) => (
        <Card key={status} style={styles.row}>
          <Stitch status={status} height={64} />
          <View style={styles.words}>
            <ThemedText variant="bodyStrong">{t(label)}</ThemedText>
            <ThemedText variant="small">{t(hint)}</ThemedText>
          </View>
        </Card>
      ))}
    </StackScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
});
