import { Card } from '@/components/card';
import { RecordRow } from '@/components/record-row';
import { ThemedText } from '@/components/themed-text';
import type { MoneyRecord } from '@/db/records';
import { useI18n } from '@/i18n';

/** The single most useful thing to do now: the record whose proof needs attention. */
export function NextStep({ weakest }: { weakest: MoneyRecord }) {
  const { t } = useI18n();
  return (
    <Card tone="yellow">
      <ThemedText variant="heading" role="heading">
        {t('whatNext')}
      </ThemedText>
      <ThemedText>
        {t(weakest.evidenceStatus === 'DISPUTED' ? 'nextDisputed' : 'nextUnproven')}
      </ThemedText>
      <RecordRow record={weakest} />
    </Card>
  );
}
