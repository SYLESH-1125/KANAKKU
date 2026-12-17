import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { Money } from '@/components/money';
import { Stitch, type EvidenceStatus } from '@/components/stitch';
import { ThemedText } from '@/components/themed-text';
import type { HomeFacts } from '@/db/insights';
import type { MonthSummary } from '@/db/records';
import { useI18n, type MessageKey } from '@/i18n';
import { spacing } from '@/theme';

/** This month's earnings, always split by how well they are proven. */
export function Month({ summary, facts }: { summary: MonthSummary; facts: HomeFacts }) {
  const { t } = useI18n();
  return (
    <View style={styles.group}>
      <Card tone="lime">
        <ThemedText>{t('thisMonth')}</ThemedText>
        <Money variant="figure" paise={summary.workIncome} />
      </Card>
      <Card>
        <Part status="DIGITALLY_RECORDED" label="proofDigital" paise={summary.digital} />
        <Part
          status="CUSTOMER_CORROBORATED"
          label="proofCustomer"
          paise={summary.corroborated}
        />
        <Part status="WORKER_DECLARED" label="proofDeclared" paise={summary.declared} />
        {summary.disputed > 0 ? (
          <Part status="DISPUTED" label="notCounted" paise={summary.disputed} />
        ) : null}
        {facts.received !== summary.workIncome ? (
          <View style={styles.line}>
            <ThemedText style={styles.label}>{t('receivedThisMonth')}</ThemedText>
            <Money paise={facts.received} />
          </View>
        ) : null}
        <View style={styles.line}>
          <ThemedText style={styles.label}>{t('spent')}</ThemedText>
          <Money paise={summary.expenses} />
        </View>
        <View style={styles.line}>
          <ThemedText style={styles.label}>{t('recordsThisMonth')}</ThemedText>
          <ThemedText variant="bodyStrong" language="en">
            {facts.recordCount}
          </ThemedText>
        </View>
      </Card>
    </View>
  );
}

function Part(props: { status: EvidenceStatus; label: MessageKey; paise: number }) {
  const { t } = useI18n();
  return (
    <View style={styles.part}>
      <Stitch status={props.status} height={40} />
      <ThemedText style={styles.label}>{t(props.label)}</ThemedText>
      <Money paise={props.paise} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  part: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  line: { flexDirection: 'row', gap: spacing.md },
  label: { flex: 1 },
});
