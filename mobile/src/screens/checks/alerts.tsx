import { useRouter } from 'expo-router';

import { Card } from '@/components/card';
import { InsightCard } from '@/components/insight-card';
import { LinkRow } from '@/components/link-row';
import { StackScreen } from '@/components/screen';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { loadFacts, type Facts } from '@/money-facts/load';
import { profileProgress, useProfile } from '@/profile/profile';
import { sectionTitles } from '@/screens/setup';

/** What is waiting for the worker, the most pressing first. The bell shows a dot for these. */
export const alertsIn = ({ checks, lateDues }: Facts) =>
  (
    [
      { key: 'alertDisputed', icon: 'message', count: checks.disputed.length, to: '/checks' },
      { key: 'alertLate', icon: 'wallet', count: lateDues, to: '/dues' },
      { key: 'alertRepeats', icon: 'check', count: checks.repeats.length, to: '/checks' },
      { key: 'alertUnproven', icon: 'shield', count: checks.unproven.length, to: '/checks' },
    ] as const
  ).filter(({ count }) => count > 0);

/** What the bell opens: only things that are true right now, each leading to where it is settled. */
export function AlertsScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { next } = profileProgress(useProfile());
  const { value } = useLoaded(loadFacts);
  if (!value) return null;
  const alerts = alertsIn(value);
  if (alerts.length === 0 && !next) {
    return (
      <StackScreen>
        <InsightCard lines={[t('alertsNone')]} />
      </StackScreen>
    );
  }
  return (
    <StackScreen>
      <Card>
        {alerts.map(({ key, icon, count, to }) => (
          <LinkRow
            key={key}
            icon={icon}
            title={t(key).replace('{n}', String(count))}
            onPress={() => router.push(to)}
          />
        ))}
        {next ? (
          <LinkRow
            icon="person"
            title={t('continueSetup')}
            value={t('profileNext').replace('{step}', t(sectionTitles[next]))}
            onPress={() => router.push({ pathname: '/setup/[step]', params: { step: next } })}
          />
        ) : null}
      </Card>
    </StackScreen>
  );
}
