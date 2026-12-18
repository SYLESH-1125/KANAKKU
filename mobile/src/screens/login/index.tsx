import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { askForCode, checkCode, endSession, saveSession, useSession, type CodeSent } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { ManyChoices } from '@/components/many-choices';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n, type MessageKey } from '@/i18n';
import { playIntro } from '@/components/intro-state';
import { endWelcome, useProfile } from '@/profile/profile';
import { claimRecords, syncNow } from '@/sync/sync';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { parsePhone } from '@/utils/phone';
import { problemText } from '@/utils/problem';

type Step = { at: 'number' } | { at: 'code'; phone: string; sent: CodeSent } | { at: 'getting' };

const agreements = ['agreeNotice', 'agreeAdult'] as const;

/** One way in for new and returning workers: a mobile number and a code. */
export function Login() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: 'number' });
  const [number, setNumber] = useState(__DEV__ ? ({ meena: '9000000001', arun: '9000000002', ramesh: '9000000003' } as Record<string, string>)[demo ?? ''] ?? '' : '');
  const [agreed, setAgreed] = useState<(typeof agreements)[number][]>([]);
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const phone = parsePhone(number);
  const allAgreed = agreed.length === agreements.length;

  async function run(task: () => Promise<void>) {
    setWorking(true);
    setProblem(null);
    try {
      await task();
    } catch (error) {
      setProblem(problemText(error));
    }
    setWorking(false);
  }

  function send() {
    setTried(true);
    if (!phone || !allAgreed) return;
    run(async () => {
      const sent = await askForCode(phone);
      setCode('');
      setStep({ at: 'code', phone, sent });
    });
  }

  const verify = (challengeId: string) =>
    run(async () => {
      const { isNew, ...session } = await checkCode(challengeId, code);
      if (!(await claimRecords(db, session))) {
        await endSession(session.token).catch(() => {});
        setStep({ at: 'number' });
        setProblem('otherAccount');
        return;
      }
      await saveSession(session);
      playIntro();
      setStep({ at: 'getting' });
      // Offline sync retries later; a revoked session instead returns to sign-in.
      await syncNow(db);
      if (useSession.getState().session?.token !== session.token) {
        setStep({ at: 'number' });
        setProblem('signInAgain');
        return;
      }
      const { welcomed, name } = useProfile.getState();
      if (welcomed) router.replace('/');
      // A returning worker's answers have arrived, so the welcome questions are not needed.
      else if (!isNew && name) endWelcome();
      else router.replace({ pathname: '/welcome/[step]', params: { step: 'details' } });
    });

  const alert = problem ? (
    <ThemedText role="alert" style={styles.problem}>
      {t(problem)}
    </ThemedText>
  ) : null;

  if (step.at === 'getting') {
    return (
      <StackScreen>
        <View style={styles.getting} aria-live="polite">
          <ActivityIndicator size="large" color={colors.brand} />
          <ThemedText>{t('gettingRecords')}</ThemedText>
        </View>
      </StackScreen>
    );
  }

  if (step.at === 'code') {
    const { sent } = step;
    return (
      <StackScreen>
        <View>
          <ThemedText variant="title" role="heading">
            {t('codeTitle')}
          </ThemedText>
          <ThemedText language="en">{t('codeFor').replace('{phone}', step.phone)}</ThemedText>
        </View>
        {sent.testCode ? (
          <View style={styles.test}>
            <ThemedText>{t('testCode').replace('{code}', sent.testCode)}</ThemedText>
          </View>
        ) : (
          <ThemedText>{t('codeSentHint')}</ThemedText>
        )}
        <Field
          label={t('codeLabel')}
          large
          value={code}
          onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
          keyboardType="number-pad"
          autoComplete="sms-otp"
          maxLength={6}
          autoFocus
        />
        <View style={styles.group}>
          {alert}
          <Button
            title={t('verify')}
            loading={working}
            disabled={code.length !== 6}
            onPress={() => verify(sent.challengeId)}
          />
          <Button variant="quiet" title={t('newCode')} disabled={working} onPress={send} />
          <Button
            variant="quiet"
            title={t('changeNumber')}
            disabled={working}
            onPress={() => {
              setProblem(null);
              setStep({ at: 'number' });
            }}
          />
        </View>
      </StackScreen>
    );
  }

  return (
    <StackScreen>
      <View>
        <ThemedText variant="title" role="heading">
          {t('loginTitle')}
        </ThemedText>
        <ThemedText>{t('loginWhy')}</ThemedText>
      </View>
      <Field
        label={t('mobileNumber')}
        large
        value={number}
        onChangeText={setNumber}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={16}
        error={tried && !phone ? t('mobileError') : null}
      />
      <Card>
        <ThemedText variant="heading" role="heading">
          {t('noticeTitle')}
        </ThemedText>
        <ThemedText>{t('noticeWhat')}</ThemedText>
        <ThemedText>{t('noticeWhy')}</ThemedText>
        <ThemedText>{t('noticeStop')}</ThemedText>
      </Card>
      <ManyChoices
        label={t('noticeTitle')}
        options={agreements.map((value) => ({ value, label: t(value) }))}
        value={agreed}
        onChange={setAgreed}
      />
      <View style={styles.group}>
        {tried && !allAgreed ? (
          <ThemedText role="alert" style={styles.problem}>
            {t('agreeError')}
          </ThemedText>
        ) : null}
        {alert}
        <Button title={t('sendCode')} loading={working} onPress={send} />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  problem: { color: colors.disputed },
  getting: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xxl },
  test: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.declared,
    backgroundColor: colors.paper,
  },
}));
