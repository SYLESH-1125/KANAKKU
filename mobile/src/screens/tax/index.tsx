import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { Money } from '@/components/money';
import { Progress } from '@/components/progress';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { yearTotals } from '@/money-facts/compare';
import { loadFacts } from '@/money-facts/load';
import { spacing } from '@/theme';

/** ₹20 lakh in paise: the limit for services in most states, as published in December 2026. */
const SERVICE_LIMIT = 200_000_000;

/** The year's totals an accountant asks for first, and the two taxes in plain words. */
export function TaxScreen() {
  const { t } = useI18n();
  const { value } = useLoaded(loadFacts);
  if (!value) return null;
  const year = yearTotals(value.records, value.today);
  const percent = Math.floor((year.income / SERVICE_LIMIT) * 100);

  return (
    <StackScreen>
      <Card tone="lime">
        <ThemedText variant="heading" role="heading">
          {t('taxYear').replace('{year}', year.name)}
        </ThemedText>
        <View style={styles.line}>
          <ThemedText style={styles.words}>{t('taxIncome')}</ThemedText>
          <Money paise={year.income} />
        </View>
        <View style={styles.line}>
          <ThemedText style={styles.words}>{t('taxCosts')}</ThemedText>
          <Money paise={year.costs} />
        </View>
        <View style={styles.line}>
          <ThemedText style={styles.words}>{t('taxBills')}</ThemedText>
          <ThemedText variant="bodyStrong" language="en">
            {`${year.withBill} / ${year.costCount}`}
          </ThemedText>
        </View>
      </Card>
      <Card>
        <ThemedText variant="heading" role="heading">
          {t('taxGst')}
        </ThemedText>
        <Progress percent={Math.min(100, percent)} label={t('taxGst')} />
        <ThemedText variant="bodyStrong">{t('taxOf').replace('{n}', String(percent))}</ThemedText>
        <ThemedText>{t('taxGstHint')}</ThemedText>
      </Card>
      <Card>
        <ThemedText variant="heading" role="heading" language="en">
          TDS
        </ThemedText>
        <ThemedText>{t('taxTdsHint')}</ThemedText>
      </Card>
      <ThemedText variant="small">{t('taxNote')}</ThemedText>
    </StackScreen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
});
