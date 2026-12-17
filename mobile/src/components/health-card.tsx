import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useI18n } from '@/i18n';
import { levelOf, type Score } from '@/money-facts/score';
import { moneyFont, spacing } from '@/theme';

import { Card } from './card';
import { Character, Sparks } from './character';
import { Pill } from './pill';
import { Progress } from './progress';
import { ThemedText } from './themed-text';

const tones = { GOOD: 'good', FAIR: 'fair', WEAK: 'weak' } as const;

/** The score, or how far the worker is from having one. */
export function HealthCard({ score, change }: { score: Score; change: number | null }) {
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  // With large text or a narrow phone the words need the whole card.
  const hasRoom = Math.min(width, 460) / fontScale >= 350;
  const { total, checked } = score;
  return (
    <Card tone="lime" style={styles.card}>
      <View style={styles.top}>
        <ThemedText variant="heading" role="heading" style={styles.title}>
          {t('healthTitle')}
        </ThemedText>
        {total === null ? null : <Pill tone={tones[levelOf(total)]}>{t(levelOf(total))}</Pill>}
      </View>
      <View style={[styles.words, hasRoom && styles.beside]}>
        {total === null ? (
          <>
            <ThemedText variant="heading">{t('scoreNotYet')}</ThemedText>
            <Progress percent={checked} label={t('healthTitle')} />
          </>
        ) : (
          <View
            accessible
            aria-label={t('a_SCORE').replace('{n}', String(total))}
            style={styles.number}>
            <ThemedText variant="figure" language="en" style={styles.total}>
              {total}
            </ThemedText>
            <ThemedText language="en">/ 100</ThemedText>
          </View>
        )}
        {change ? (
          <Pill tone={change > 0 ? 'soft' : 'weak'}>
            {t('scoreChange').replace('{n}', change > 0 ? `+${change}` : `−${-change}`)}
          </Pill>
        ) : null}
        {checked < 100 ? (
          <ThemedText variant="small">
            {t('scoreChecked').replace('{n}', String(checked))}
          </ThemedText>
        ) : null}
      </View>
      {hasRoom ? (
        <>
          <Sparks size={32} style={styles.sparks} />
          <Character pose="point" width={134} height={140} style={styles.character} />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 188 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1 },
  words: { gap: spacing.sm },
  beside: { paddingRight: 128 },
  number: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  total: { fontFamily: moneyFont, fontSize: 48, lineHeight: 60 },
  character: { position: 'absolute', right: spacing.xs, bottom: 0 },
  sparks: { position: 'absolute', right: 124, bottom: 96 },
});
