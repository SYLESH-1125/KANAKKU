import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { useSession } from '@/account/session';
import { canSyncDeviceRecords, syncNow, syncProfileOnly } from '@/sync/sync';
import { Card } from '@/components/card';
import { Character, Sparks } from '@/components/character';
import { Choices } from '@/components/choices';
import { Icon, type IconName } from '@/components/icon';
import { LanguagePicker } from '@/components/language-picker';
import { Logo } from '@/components/logo';
import { ManyChoices } from '@/components/many-choices';
import { Progress } from '@/components/progress';
import { StackScreen } from '@/components/screen';
import { Clouds, Sky } from '@/components/sky';
import { ThemedText } from '@/components/themed-text';
import { useI18n, type MessageKey } from '@/i18n';
import {
  endWelcome,
  incomeSources,
  occupations,
  profileProgress,
  sections,
  updateProfile,
  useProfile,
  workAnswers,
  type Profile,
  type Section,
} from '@/profile/profile';
import { makeStyles, spacing } from '@/theme';

import { PersonChoice } from '../look/person-choice';
import { startTour } from '../tour/state';
import { Details, detailsReady } from './details';

const welcomePages = ['hello', 'language', 'intro'] as const;
const steps = [...welcomePages, ...sections, 'ready'] as const;
type Step = (typeof steps)[number];

export const sectionTitles: Record<Section, MessageKey> = {
  details: 'detailsTitle',
  occupation: 'occupationTitle',
  work: 'workTitle',
  sources: 'sourcesTitle',
  privacy: 'privacyTitle',
};

const isSection = (step: Step): step is Section => step in sectionTitles;
const isStep = (text: string | undefined): text is Step => steps.includes(text as Step);

/** What must be answered before Next. The rest can be left empty. */
const canContinue: Partial<Record<Step, (profile: Profile) => boolean>> = {
  details: detailsReady,
  occupation: (profile) => profile.occupations.length > 0,
  sources: (profile) => profile.incomeSources.length > 0,
};

/**
 * One step of setup. A new worker walks through all of them. Later, the same steps are opened
 * from Home to fill in what is missing, or from Profile to change one answer.
 */
export function Setup() {
  const styles = useStyles();
  const { t } = useI18n();
  const router = useRouter();
  const db = useSQLiteContext();
  const session = useSession((state) => state.session);
  const insets = useSafeAreaInsets();
  const profile = useProfile();
  const params = useLocalSearchParams<{ step?: string; only?: string }>();
  const step: Step = isStep(params.step) ? params.step : 'hello';
  const [tried, setTried] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishProblem, setFinishProblem] = useState(false);
  const isNew = !profile.welcomed;

  function next() {
    if (canContinue[step]?.(profile) === false) {
      setTried(true);
      return;
    }
    // Read from the store: the privacy step has only just been saved.
    if (step === 'privacy') updateProfile({ privacyReadAt: new Date().toISOString() });
    if (isNew && step === 'language') {
      router.push({ pathname: '/welcome/[step]', params: { step: 'login' } });
      return;
    }
    if (isNew && step === 'details') {
      router.push({ pathname: '/welcome/[step]', params: { step: 'occupation' } });
      return;
    }
    if (isNew && step === 'occupation') {
      router.push({ pathname: '/welcome/[step]', params: { step: 'ready' } });
      return;
    }
    if (isNew) {
      const following = steps[steps.indexOf(step) + 1];
      router.push({ pathname: '/welcome/[step]', params: { step: following } });
      return;
    }
    const missing = profileProgress(useProfile.getState()).next;
    // A step left unfinished on purpose must not bring the worker back to itself.
    if (params.only || !missing || missing === step) {
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }
    else router.replace({ pathname: '/setup/[step]', params: { step: missing } });
  }

  // The welcome screens close by themselves once this is saved. Home opens with the tour.
  async function finish() {
    if (finishing) return;
    if (session) {
      setFinishing(true);
      const saved = await (await canSyncDeviceRecords(db, session.workerId) ? syncNow(db) : syncProfileOnly());
      setFinishing(false);
      if (!saved || useSession.getState().session?.token !== session.token) {
        setFinishProblem(true);
        return;
      }
    }
    endWelcome();
    startTour();
  }

  if (step === 'hello') {
    return (
      <View style={styles.page}>
        <Sky />
        <Clouds />
        <ScrollView
          contentContainerStyle={[
            styles.hello,
            { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.lg },
          ]}>
          <Logo />
          <ThemedText variant="brand" role="heading" language="en" style={styles.brand}>
            KANAKKU
          </ThemedText>
          <ThemedText style={styles.tagline}>{t('tagline')}</ThemedText>
          <View style={styles.character}>
            <Sparks size={54} style={styles.sparks} />
            <Character pose="hello" height={430} width={290} style={styles.helper} />
          </View>
          <Button
            variant="dark"
            arrow
            title={t('getStarted')}
            onPress={next}
            style={styles.start}
          />
          {__DEV__ ? <Button variant="secondary" title="Explore demo" onPress={() => router.push('/welcome/demo')} /> : null}
          <View aria-hidden style={styles.dots}>
            {welcomePages.map((page) => (
              <View key={page} style={[styles.dot, page === step && styles.dotNow]} />
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  if (step === 'ready') {
    return (
      <StackScreen>
        <View style={styles.ready}>
          <Character pose="cheer" height={320} width={200} />
          <ThemedText variant="title" role="heading" style={styles.centred}>
            {t('readyTitle')}
          </ThemedText>
          <ThemedText style={styles.centred}>{t('readyHint')}</ThemedText>
        </View>
        {finishProblem ? <ThemedText accessibilityRole="alert">Your profile has not finished saving. Check the connection and try again.</ThemedText> : null}
        <Button title={t('goHome')} onPress={() => void finish()} loading={finishing} />
      </StackScreen>
    );
  }

  const title = isSection(step)
    ? t(sectionTitles[step])
    : t(step === 'language' ? 'language' : 'welcomeTitle');
  const place = isSection(step) ? sections.indexOf(step) : -1;

  return (
    <StackScreen>
      <Stack.Screen options={{ title: isSection(step) ? t('setupTitle') : '' }} />
      <View style={styles.top}>
        {isNew && place >= 0 ? (
          <Progress percent={((place + 1) / sections.length) * 100} label={t('setupTitle')} />
        ) : null}
        <ThemedText variant="title" role="heading">
          {title}
        </ThemedText>
      </View>

      <StepBody step={step} profile={profile} tried={tried} />

      <View style={styles.actions}>
        {tried && canContinue[step]?.(profile) === false ? (
          <ThemedText role="alert" style={styles.problem}>
            {t(step === 'details' ? 'fixFirst' : 'chooseOne')}
          </ThemedText>
        ) : null}
        {step === 'intro' ? (
          <Button title={t('createOrLogin')} onPress={() =>
              router.push({ pathname: '/welcome/[step]', params: { step: 'login' } })
            } />
        ) : null}
        <Button
          variant={step === 'intro' ? 'quiet' : 'primary'}
          title={t(nextLabel(step, isNew))}
          onPress={next}
        />
        {isNew && isSection(step) && step !== 'details' && step !== 'occupation' ? (
          <Button variant="quiet" title={t('later')} onPress={() => void finish()} loading={finishing} />
        ) : null}
      </View>
    </StackScreen>
  );
}

function nextLabel(step: Step, isNew: boolean): MessageKey {
  if (step === 'intro') return 'continueWithout';
  if (step === 'privacy') return 'understand';
  return isNew ? 'next' : 'save';
}

function StepBody({ step, profile, tried }: { step: Step; profile: Profile; tried: boolean }) {
  const styles = useStyles();
  const { t } = useI18n();
  const options = <T extends MessageKey>(values: readonly T[]) =>
    values.map((value) => ({ value, label: t(value) }));

  switch (step) {
    case 'language':
      return (
        <>
          <LanguagePicker />
          {profile.welcomed ? null : <PersonChoice />}
        </>
      );
    case 'intro':
      return (
        <>
          <Character pose="work" height={210} width={160} style={styles.middle} />
          <Lines
            lines={[
              ['cash', 'welcomeCash'],
              ['shield', 'welcomeProof'],
              ['chart', 'welcomeHistory'],
            ]}
          />
        </>
      );
    case 'details':
      return <Details profile={profile} tried={tried} />;
    case 'occupation':
      return (
        <View style={styles.top}>
          <ThemedText>{t('chooseAll')}</ThemedText>
          <ManyChoices
            label={t('occupationTitle')}
            options={options(occupations)}
            value={profile.occupations}
            onChange={(value) => updateProfile({ occupations: value })}
          />
        </View>
      );
    case 'work':
      return (
        <>
          <Choices
            label={t('experience')}
            options={options(workAnswers.experience)}
            value={profile.experience}
            onChange={(experience) => updateProfile({ experience })}
          />
          <Choices
            label={t('workplace')}
            options={options(workAnswers.workplace)}
            value={profile.workplace}
            onChange={(workplace) => updateProfile({ workplace })}
          />
          <Choices
            label={t('earnings')}
            options={options(workAnswers.earnings)}
            value={profile.earnings}
            onChange={(earnings) => updateProfile({ earnings })}
          />
          <Choices
            label={t('orders')}
            options={options(workAnswers.orders)}
            value={profile.orders}
            onChange={(orders) => updateProfile({ orders })}
          />
          <Choices
            label={t('repeatCustomers')}
            options={options(workAnswers.repeatCustomers)}
            value={profile.repeatCustomers}
            onChange={(repeatCustomers) => updateProfile({ repeatCustomers })}
          />
        </>
      );
    case 'sources':
      return (
        <View style={styles.top}>
          <ThemedText>{t('chooseAll')}</ThemedText>
          <ManyChoices
            label={t('sourcesTitle')}
            options={options(incomeSources)}
            value={profile.incomeSources}
            onChange={(value) => updateProfile({ incomeSources: value })}
          />
        </View>
      );
    case 'privacy':
      return (
        <Lines
          lines={[
            ['lock', 'privacyPhone'],
            ['cloud', 'privacyServer'],
            ['message', 'privacyAsk'],
            ['person', 'privacyShare'],
          ]}
        />
      );
    default:
      return null;
  }
}

function Lines({ lines }: { lines: [IconName, MessageKey][] }) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <Card style={styles.lines}>
      {lines.map(([icon, key]) => (
        <View key={key} style={styles.line}>
          <Icon name={icon} size={36} />
          <ThemedText style={styles.words}>{t(key)}</ThemedText>
        </View>
      ))}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  page: { flex: 1 },
  hello: { flexGrow: 1, alignItems: 'center', paddingHorizontal: spacing.lg },
  brand: { marginTop: spacing.sm, transform: [{ skewX: '-8deg' }, { rotate: '-2deg' }] },
  dots: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  dot: { width: 9, height: 9, borderRadius: 9, backgroundColor: colors.skyDeep },
  dotNow: { backgroundColor: colors.brand },
  sparks: { position: 'absolute', left: -14, top: '16%' },
  tagline: { textAlign: 'center', maxWidth: 220 },
  // Takes the free height, so the button stays at the bottom of every phone.
  // Takes the room that is left, so the button stays in sight on a short phone.
  character: { flexGrow: 1, flexBasis: 250, marginVertical: spacing.md },
  helper: { flex: 1, height: undefined },
  start: { minWidth: 250 },
  middle: { alignSelf: 'center' },
  ready: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
  centred: { textAlign: 'center' },
  top: { gap: spacing.md },
  actions: { gap: spacing.sm },
  problem: { color: colors.disputed },
  lines: { gap: spacing.lg },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
}));
