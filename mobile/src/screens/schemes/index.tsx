import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { useProfile } from '@/profile/profile';
import { spacing } from '@/theme';

import { CHECKED_ON, matchSchemes } from './schemes';

/** Government schemes that may suit the worker, why, and where to check. Never says "you qualify". */
export function SchemesScreen() {
  const { t, formatDay } = useI18n();
  const router = useRouter();
  const profile = useProfile();
  const [failed, setFailed] = useState(false);
  const matches = matchSchemes(profile, new Date().getFullYear());
  const unanswered = profile.occupations.length === 0 ? 'occupation' : profile.birthYear ? null : 'details';

  return (
    <StackScreen>
      <ThemedText>{t('schemesIntro')}</ThemedText>
      {unanswered ? (
        <Card tone="yellow">
          <ThemedText>{t(unanswered === 'occupation' ? 'schemesWork' : 'schemesAge')}</ThemedText>
          <Button
            variant="secondary"
            title={t('continueSetup')}
            onPress={() =>
              router.push({ pathname: '/setup/[step]', params: { step: unanswered, only: '1' } })
            }
          />
        </Card>
      ) : null}
      {failed ? <ThemedText role="alert">{t('schemesNoBrowser')}</ThemedText> : null}
      {matches.map(({ scheme, because }) => (
        <Card key={scheme.key}>
          <View style={styles.head}>
            <Icon name={scheme.icon} />
            <ThemedText variant="heading" role="heading" language="en" style={styles.name}>
              {scheme.name}
            </ThemedText>
          </View>
          <ThemedText>{t(`scheme_${scheme.key}`)}</ThemedText>
          <ThemedText variant="small">{t(`scheme_${scheme.key}_who`)}</ThemedText>
          {because ? (
            <ThemedText variant="small">
              {t('schemeBecause').replace('{work}', t(because))}
            </ThemedText>
          ) : null}
          <Button
            variant="secondary"
            title={t('schemeOpen')}
            onPress={() => {
              setFailed(false);
              Linking.openURL(scheme.link).catch(() => setFailed(true));
            }}
          />
        </Card>
      ))}
      <ThemedText variant="small">
        {t('schemesNote').replace('{day}', formatDay(CHECKED_ON))}
      </ThemedText>
    </StackScreen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
});
