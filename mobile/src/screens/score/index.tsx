import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ActionCard } from '@/components/action-card';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { HealthCard } from '@/components/health-card';
import { Progress } from '@/components/progress';
import { StackScreen } from '@/components/screen';
import { StepsLine } from '@/components/steps-line';
import { ThemedText } from '@/components/themed-text';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { loadFacts } from '@/money-facts/load';
import { levelOf, RECORDS_NEEDED, type ScoreLine, type ScorePart } from '@/money-facts/score';
import { findTrustWarnings } from '@/money-facts/trust';
import { profileProgress, useProfile } from '@/profile/profile';
import { trustLines } from '@/screens/passport/report';
import { makeStyles, spacing } from '@/theme';

/** The part that would add the most: what is missing, or where points are being lost. */
function weakestPart(lines: ScoreLine[]): ScorePart | null {
  const [most] = lines
    .map(({ part, points, of }) => ({ part, lost: of - (points ?? 0) }))
    .sort((a, b) => b.lost - a.lost);
  return most.lost > 0 ? most.part : null;
}

/** What has to be written down before a part can be judged. */
const needs = (part: ScorePart) =>
  part === 'regular' || part === 'steady' || part === 'evidence' || part === 'clean'
    ? (`need_${part}` as const)
    : 'scoreMissing';

/** The score with every reason behind it, and the steps towards being ready for credit. */
export function ScoreScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const router = useRouter();
  const profile = profileProgress(useProfile());
  const { value } = useLoaded(loadFacts);
  if (!value) return null;
  const { score, change, records, family } = value;
  const warnings = trustLines(findTrustWarnings(records, family), t);

  const evidence = score.lines.find(({ part }) => part === 'evidence');
  const steps = [
    {
      label: t('stepRecords'),
      done: records.filter(({ cancelled }) => !cancelled).length >= RECORDS_NEEDED,
    },
    {
      label: t('stepProof'),
      done: evidence?.points != null && evidence.points >= evidence.of / 2,
    },
    { label: t('stepProfile'), done: profile.percent === 100 },
    { label: t('stepReady'), done: score.total !== null && levelOf(score.total) === 'GOOD' },
  ];

  const part = weakestPart(score.lines);
  const improve = () => {
    if (part === 'profile' && profile.next) {
      router.push({ pathname: '/setup/[step]', params: { step: profile.next } });
    } else if (records.length > 0 && (part === 'clean' || part === 'evidence')) {
      router.push('/checks');
    } else {
      router.push('/add');
    }
  };

  return (
    <StackScreen>
      <HealthCard score={score} change={change} />

      <Card tone="lime">
        <ThemedText variant="heading" role="heading">
          {t('progressTitle')}
        </ThemedText>
        <StepsLine steps={steps} />
        <Character
          pose={steps.every(({ done }) => done) ? 'cheer' : 'think'}
          height={150}
          width={130}
          style={styles.character}
        />
      </Card>

      <ActionCard
        icon="trophy"
        title={t('scoreNext')}
        hint={t(part ? `do_${part}` : 'do_nothing')}
        onPress={improve}
      />

      <Card>
        <ThemedText variant="heading" role="heading">
          {t('scoreParts')}
        </ThemedText>
        {score.lines.map(({ part: name, points, of }) => (
          <View key={name} style={styles.part}>
            <View style={styles.line}>
              <ThemedText variant="bodyStrong" style={styles.words}>
                {t(`part_${name}`)}
              </ThemedText>
              <ThemedText variant="bodyStrong" language="en">
                {points === null ? `– / ${of}` : `${points} / ${of}`}
              </ThemedText>
            </View>
            {points === null ? (
              <ThemedText variant="small" style={styles.missing}>
                {t(needs(name))}
              </ThemedText>
            ) : (
              <Progress percent={Math.round((points / of) * 100)} label={t(`part_${name}`)} />
            )}
            {points === of ? null : <ThemedText variant="small">{t(`do_${name}`)}</ThemedText>}
          </View>
        ))}
      </Card>
      {warnings.length > 0 ? (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('trustTitle')}
          </ThemedText>
          {warnings.map((line) => (
            <ThemedText key={line} style={styles.warning}>
              {line}
            </ThemedText>
          ))}
        </Card>
      ) : null}
      <ThemedText variant="small">{t('scoreNote')}</ThemedText>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  character: { alignSelf: 'center', marginBottom: -spacing.md },
  part: { gap: spacing.xs, paddingVertical: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.md },
  words: { flex: 1 },
  missing: { color: colors.declared },
  warning: { color: colors.disputed },
}));
