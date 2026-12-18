import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { useSession } from '@/account/session';
import { logOut } from '@/account/leave';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { LinkRow } from '@/components/link-row';
import { Progress } from '@/components/progress';
import { Screen } from '@/components/screen';
import { DemoButton } from '@/demo/demo-button';
import { DemoPersonaPortrait } from '@/demo/persona-portrait';
import { demoPersonaForPhone } from '@/demo/personas';
import { DemoDataNotice } from '@/components/demo-data-notice';
import { ThemedText } from '@/components/themed-text';
import { languages, useI18n } from '@/i18n';
import { useFamily } from '@/profile/family';
import { profileProgress, useProfile } from '@/profile/profile';
import { startTour } from '@/screens/tour/state';
import { makeStyles, radius, spacing, useLook } from '@/theme';

export function ProfileHome() {
  const db = useSQLiteContext();
  const [switchError, setSwitchError] = useState(false);
  const styles = useStyles();
  const { t, language } = useI18n();
  const router = useRouter();
  const profile = useProfile();
  const look = useLook();
  const family = useFamily((state) => state.members);
  const session = useSession((state) => state.session);
  const demoPersona = __DEV__ ? demoPersonaForPhone(session?.phone) : undefined;
  const { percent } = profileProgress(profile);
  const change = (step: string) =>
    router.push({ pathname: '/setup/[step]', params: { step, only: '1' } });
  const list = (values: (string | null)[]) => values.filter(Boolean).join(', ') || t('notFilled');

  return (
    <Screen
      title={profile.name.trim() || t('tabProfile')}
      picture={
        <View style={styles.photo}>
          {demoPersona
            ? <DemoPersonaPortrait persona={demoPersona} />
            : <Character pose="face" height={64} width={64} />}
        </View>
      }>
      <DemoDataNotice />
      <Card tone="lime">
        <ThemedText variant="bodyStrong">
          {percent === 100
            ? t('profileDone')
            : t('profileProgress').replace('{n}', String(percent))}
        </ThemedText>
        <Progress percent={percent} label={t('setupTitle')} />
      </Card>

      <Card style={styles.rows}>
        <LinkRow
          icon="passport"
          title={t('passportTitle')}
          value={t('passportHint')}
          onPress={() => router.push('/passport')}
        />
        <LinkRow
          icon="schemes"
          title={t('schemesTitle')}
          value={t('schemesHint')}
          onPress={() => router.push('/schemes')}
        />
      </Card>

      <Card style={styles.rows}>
        <LinkRow
          icon="person"
          title={t('detailsTitle')}
          value={list([profile.name.trim(), profile.place, profile.district, profile.state])}
          onPress={() => change('details')}
        />
        <LinkRow
          icon="work"
          title={t('yourWork')}
          value={list(profile.occupations.map((one) => t(one)))}
          onPress={() => change('occupation')}
        />
        <LinkRow
          icon="clock"
          title={t('workTitle')}
          value={list([
            profile.experience && t(profile.experience),
            profile.workplace && t(profile.workplace),
            profile.earnings && t(profile.earnings),
          ])}
          onPress={() => change('work')}
        />
        <LinkRow
          icon="wallet"
          title={t('sourcesTitle')}
          value={list(profile.incomeSources.map((one) => t(one)))}
          onPress={() => change('sources')}
        />
        <LinkRow
          icon="person"
          title={t('familyTitle')}
          value={family.length > 0 ? list(family.map(({ name }) => name)) : t('familyNone')}
          onPress={() => router.push('/family')}
        />
        <LinkRow
          icon="message"
          title={t('whatsappTitle')}
          onPress={() => router.push('/whatsapp')}
        />
      </Card>

      <Card style={styles.rows}>
        <LinkRow
          icon="language"
          title={t('language')}
          value={languages.find(({ code }) => code === language)?.name}
          onPress={() => change('language')}
        />
        <LinkRow
          icon="palette"
          title={t('youAre')}
          value={look.person ? t(look.person) : t('notFilled')}
          onPress={() => router.push('/look')}
        />
        <LinkRow
          icon="cloud"
          title={t('accountTitle')}
          value={session ? session.phone : t('signedOut')}
          onPress={() => router.push('/account')}
        />
        <LinkRow icon="link" title={t('channels')} onPress={() => router.push('/channels')} />
        <LinkRow icon="shield" title={t('proofTitle')} onPress={() => router.push('/proof')} />
        <LinkRow icon="lock" title={t('privacyTitle')} onPress={() => change('privacy')} />
        <LinkRow
          icon="tour"
          title={t('tourReplay')}
          onPress={() => {
            startTour();
            router.navigate('/');
          }}
        />
      </Card>

      {session ? (
        <Button
          variant="secondary"
          title={t('logOut')}
          onPress={() => router.push({ pathname: '/account', params: { ask: 'logOut' } })}
        />
      ) : null}
      {demoPersona ? <>
        <ThemedText variant="small">Demo workspace · synthetic records</ThemedText>
        {switchError ? <ThemedText accessibilityRole="alert">Could not safely switch while records are waiting to sync.</ThemedText> : null}
        <Button variant="secondary" title="Switch demo worker" onPress={() => {
          void logOut(db).then((safe) => {
            if (safe) router.replace('/welcome/demo');
            else setSwitchError(true);
          }).catch(() => setSwitchError(true));
        }} />
      </> : null}
      {__DEV__ ? <DemoButton /> : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  photo: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.paper,
    backgroundColor: colors.skyDeep,
  },
  rows: { gap: 0, paddingVertical: spacing.sm },
}));
