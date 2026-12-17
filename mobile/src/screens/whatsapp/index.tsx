import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { ApiError } from '@/api/client';
import {
  chatLink,
  type LinkCode,
  newLinkCode,
  unlinkWhatsApp,
  whatsAppState,
  type WhatsAppState,
} from '@/api/whatsapp';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

type Problem = 'offline' | 'signIn' | null;

/** Links the worker's own WhatsApp number, so payments can be sent to KANAKKU as messages. */
export function WhatsAppScreen() {
  const styles = useStyles();
  const { t, language } = useI18n();
  const session = useSession((state) => state.session);
  const [state, setState] = useState<WhatsAppState>();
  const [code, setCode] = useState<LinkCode>();
  const [problem, setProblem] = useState<Problem>(null);
  const [working, setWorking] = useState(false);
  const [notYet, setNotYet] = useState(false);

  const [attempt, setAttempt] = useState(0);

  const failed = (error: unknown) =>
    setProblem(error instanceof ApiError && error.status === 401 ? 'signIn' : 'offline');

  useEffect(() => {
    if (!session) return;
    let current = true;
    whatsAppState(session.token).then(
      (now) => {
        if (!current) return;
        setState(now);
        setProblem(null);
      },
      (error: unknown) => {
        if (current) failed(error);
      }
    );
    return () => {
      current = false;
    };
  }, [session, attempt]);

  async function check() {
    if (!session) return;
    try {
      const now = await whatsAppState(session.token);
      setState(now);
      return now;
    } catch (error) {
      failed(error);
    }
  }

  async function getCode() {
    if (!session) return;
    setWorking(true);
    try {
      setCode(await newLinkCode(session.token, language));
      setNotYet(false);
    } catch {
      setProblem('offline');
    } finally {
      setWorking(false);
    }
  }

  async function checkSent() {
    setWorking(true);
    const now = await check();
    setWorking(false);
    if (now?.linked) setCode(undefined);
    else setNotYet(true);
  }

  async function unlink() {
    if (!session) return;
    setWorking(true);
    try {
      await unlinkWhatsApp(session.token);
      await check();
    } catch {
      setProblem('offline');
    } finally {
      setWorking(false);
    }
  }

  const shown: Problem = session === null ? 'signIn' : problem;
  if (shown) {
    return (
      <StackScreen>
        <ThemedText>{t(shown === 'signIn' ? 'whatsappSignIn' : 'offline')}</ThemedText>
        {shown === 'offline' ? (
          <Button
            variant="secondary"
            title={t('tryAgain')}
            onPress={() => setAttempt((n) => n + 1)}
          />
        ) : null}
      </StackScreen>
    );
  }
  if (!state) return <StackScreen>{null}</StackScreen>;

  return (
    <StackScreen>
      <ThemedText>{t('whatsappIntro')}</ThemedText>

      {!state.available ? (
        <Card>
          <ThemedText>{t('whatsappOff')}</ThemedText>
        </Card>
      ) : state.linked ? (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('whatsappLinked')}
          </ThemedText>
          <ThemedText>{t('whatsappHow')}</ThemedText>
          <ThemedText variant="small" language="en" style={styles.example}>
            500 blouse stitching from Lakshmi cash
          </ThemedText>
          {state.number ? (
            <Button
              title={t('whatsappOpenChat')}
              arrow
              onPress={() => void Linking.openURL(`https://wa.me/${state.number}`)}
            />
          ) : null}
          <Button
            variant="danger"
            title={t('whatsappUnlink')}
            loading={working}
            onPress={() => void unlink()}
          />
        </Card>
      ) : code ? (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('whatsappCodeTitle')}
          </ThemedText>
          <ThemedText
            variant="title"
            language="en"
            style={styles.code}
            accessibilityLabel={code.code.split('').join(' ')}>
            {code.code}
          </ThemedText>
          <ThemedText>{t('whatsappCodeHint').replace('{phone}', session?.phone ?? '')}</ThemedText>
          <Button
            title={t('whatsappSendCode')}
            arrow
            onPress={() => void Linking.openURL(chatLink(code.number, code.code))}
          />
          <Button
            variant="secondary"
            title={t('whatsappSent')}
            loading={working}
            onPress={() => void checkSent()}
          />
          {notYet ? (
            <ThemedText variant="small" role="alert">
              {t('whatsappNotYet')}
            </ThemedText>
          ) : null}
        </Card>
      ) : (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('whatsappLinkTitle')}
          </ThemedText>
          <ThemedText>{t('whatsappLinkSteps')}</ThemedText>
          <Button title={t('whatsappGetCode')} loading={working} onPress={() => void getCode()} />
        </Card>
      )}

      <ThemedText variant="small">{t('whatsappProof')}</ThemedText>
      <ThemedText variant="small">{t('whatsappPrivacy')}</ThemedText>
    </StackScreen>
  );
}

const useStyles = makeStyles(() => ({
  code: { letterSpacing: 8, textAlign: 'center', paddingVertical: spacing.sm },
  example: { fontStyle: 'italic' },
}));
