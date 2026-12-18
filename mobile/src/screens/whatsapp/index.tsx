import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';

import { useSession } from '@/account/session';
import { ApiError } from '@/api/client';
import {
  cancelLinkCode, chatLink, type LinkCode, newLinkCode, unlinkWhatsApp,
  whatsAppState, type WhatsAppState,
} from '@/api/whatsapp';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Choices } from '@/components/choices';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';
import { parsePhone } from '@/utils/phone';

const safeNumber = (phone: string) => `+91 •••••• ${phone.slice(-4)}`;

/** Ownership is proved only by a signed inbound Meta message from the selected number. */
export function WhatsAppScreen() {
  const token = useSession((state) => state.session)?.token;
  return <WorkerWhatsAppScreen key={token ?? 'signed-out'} />;
}

function WorkerWhatsAppScreen() {
  const router = useRouter();
  const session = useSession((state) => state.session);
  const { t, language } = useI18n();
  const [state, setState] = useState<WhatsAppState>();
  const [code, setCode] = useState<LinkCode>();
  const [expiresAt, setExpiresAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [choice, setChoice] = useState<'registered' | 'another'>('registered');
  const [another, setAnother] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [sharedAcknowledged, setSharedAcknowledged] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const token = session?.token;
  const previousToken = useRef(token);
  const chosenNumber = choice === 'registered' ? session?.phone : parsePhone(another);

  // This screen may remain mounted while the authenticated demo worker changes.
  // A linking code and number must never be shown under the next worker's session.
  useEffect(() => {
    if (previousToken.current === token) return;
    previousToken.current = token;
    setState(undefined);
    setCode(undefined);
    setExpiresAt(0);
    setSecondsLeft(0);
    setChoice('registered');
    setAnother('');
    setReplacing(false);
    setSharedAcknowledged(false);
    setProblem(null);
  }, [token]);

  const describeError = (error: unknown) => {
    if (!(error instanceof ApiError)) return 'Could not reach the backend. Try again.';
    if (error.code === 'DEMO_LINK_RESTRICTED') return 'Shared demo linking is available only in development after you confirm the shared-workspace notice.';
    if (error.code === 'LINK_TOO_SOON') return 'Wait a moment before requesting another code.';
    if (error.code === 'REPLACE_CONFIRMATION_REQUIRED') return 'Confirm that you want to replace the current connection.';
    if (error.code === 'NUMBER_UNAVAILABLE') return 'This number cannot be connected. Check the number or use another.';
    if (error.status === 401) return 'Sign in again to connect WhatsApp.';
    return 'Could not complete the request. Check the backend and try again.';
  };

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const next = await whatsAppState(token);
      if (useSession.getState().session?.token !== token) return;
      setState(next);
      if (next.linked && (!code || next.linkedNumberMasked === code.intendedNumberMasked)) {
        setCode(undefined);
        setReplacing(false);
      }
      setProblem(null);
    } catch (error) {
      if (useSession.getState().session?.token === token) setProblem(describeError(error));
    }
  }, [token, code]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => {};
  }, [refresh]));

  useEffect(() => {
    if (!code || !token) return;
    const tick = () => {
      if (AppState.currentState !== 'active') return;
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setCode(undefined);
        setProblem('The code expired. Request a new one.');
      }
    };
    const clock = setInterval(tick, 1000);
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 2500);
    const foreground = AppState.addEventListener('change', (next) => {
      if (next === 'active') { tick(); void refresh(); }
    });
    return () => { clearInterval(clock); clearInterval(poll); foreground.remove(); };
  }, [code, token, expiresAt, refresh]);

  async function start() {
    if (!token || !chosenNumber) return;
    setWorking(true);
    setProblem(null);
    try {
      const next = await newLinkCode(token, language, choice === 'another' ? chosenNumber : undefined,
        replacing, Boolean(state?.demoSynthetic && sharedAcknowledged));
      if (useSession.getState().session?.token !== token) return;
      setCode(next);
      setExpiresAt(Date.now() + next.expiresInSeconds * 1000);
      setSecondsLeft(next.expiresInSeconds);
    } catch (error) {
      setProblem(describeError(error));
    } finally { setWorking(false); }
  }

  async function cancel() {
    if (token) await cancelLinkCode(token).catch(() => {});
    setCode(undefined);
    setProblem(null);
    await refresh();
  }

  async function unlink() {
    if (!token) return;
    setWorking(true);
    try {
      await unlinkWhatsApp(token);
      setCode(undefined);
      await refresh();
    } catch (error) { setProblem(describeError(error)); }
    finally { setWorking(false); }
  }

  if (!session) return <StackScreen><ThemedText>{t('whatsappSignIn')}</ThemedText></StackScreen>;
  if (!state) return <StackScreen><ThemedText>Checking WhatsApp connection…</ThemedText>
    {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
    <Button title="Retry" onPress={() => void refresh()} /></StackScreen>;

  return <StackScreen>
    <ThemedText variant="heading">Connect WhatsApp</ThemedText>
    <ThemedText>Use WhatsApp to send work details. A message becomes a draft until you confirm it.</ThemedText>
    {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
    {!state.available ? <Card><ThemedText>{t('whatsappOff')}</ThemedText></Card> : null}
    {state.available && state.linked && !replacing && !code ? <Card>
      <ThemedText variant="heading">Connected</ThemedText>
      <ThemedText>WhatsApp number: {state.linkedNumberMasked || 'connected'}</ThemedText>
      <ThemedText>Messages you confirm appear in Home and History. Reply “cancel” to discard a draft.</ThemedText>
      <Button title="Open WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${state.number}`)} />
      <Button variant="secondary" title="Change WhatsApp number" onPress={() => setReplacing(true)} />
      <Button variant="danger" title={t('whatsappUnlink')} loading={working} onPress={() => void unlink()} />
    </Card> : null}
    {state.available && code ? <Card>
      <ThemedText variant="heading">Waiting for your WhatsApp message</ThemedText>
      <ThemedText>Send from {code.intendedNumberMasked}. This does not change your login number.</ThemedText>
      <ThemedText variant="title" language="en" accessibilityLabel={code.code.split('').join(' ')}>{code.code}</ThemedText>
      <ThemedText variant="small" selectable>LINK {code.code}</ThemedText>
      <ThemedText variant="small">Code expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}. Long press the message above to copy it.</ThemedText>
      <Button title="Open WhatsApp with message" onPress={() => void Linking.openURL(chatLink(code.number, code.code))} />
      <Button variant="secondary" title="Refresh connection" onPress={() => void refresh()} />
      <Button variant="quiet" title="Change number or cancel" onPress={() => void cancel()} />
    </Card> : null}
    {state.available && state.demoSynthetic && !state.demoLinkAllowed && !state.linked ? <Card>
      <ThemedText variant="heading">Demo linking unavailable</ThemedText>
      <ThemedText>This server has not enabled shared demo linking. Use a private worker account to connect WhatsApp.</ThemedText>
      <Button variant="secondary" title="Use a private account" onPress={() => router.push({ pathname: '/account', params: { ask: 'logOut' } })} />
    </Card> : null}
    {state.available && (!state.demoSynthetic || state.demoLinkAllowed) && !code && (!state.linked || replacing) ? <Card>
      <ThemedText variant="heading">{replacing ? 'Replace WhatsApp connection' : 'Choose your WhatsApp number'}</ThemedText>
      {state.demoSynthetic ? <View style={{ gap: spacing.xs }}>
        <ThemedText>This demo worker is shared. Messages and financial records you confirm here can be seen by anyone who opens this demo account. Use only test information.</ThemedText>
        <ThemedText variant="small">One WhatsApp number can be linked to only one worker at a time. Unlink it before switching to another demo worker.</ThemedText>
        {!sharedAcknowledged ? <Button variant="secondary" title="I understand this demo is shared" onPress={() => setSharedAcknowledged(true)} /> :
          <ThemedText variant="small">Shared demo linking enabled for this session.</ThemedText>}
      </View> : null}
      <Choices label="Which number can send the linking message?" value={choice}
        options={[{ value: 'registered', label: 'My registered number' }, { value: 'another', label: 'Another number I control' }]}
        onChange={setChoice} />
      {choice === 'another' ? <View style={{ gap: spacing.xs }}>
        <ThemedText variant="small">Country code: India +91. Other country codes are not supported yet.</ThemedText>
        <Field label="WhatsApp mobile number" value={another} onChangeText={setAnother}
          keyboardType="phone-pad" autoComplete="tel" maxLength={16}
          error={another && !chosenNumber ? 'Enter a valid Indian mobile number.' : null} />
      </View> : null}
      {chosenNumber ? <ThemedText variant="small">Linking sender: {safeNumber(chosenNumber)}. Your login number stays unchanged.</ThemedText> : null}
      <Button title={replacing ? 'Confirm replacement and get code' : 'Get linking code'} loading={working}
        disabled={!chosenNumber || (state.demoSynthetic && !sharedAcknowledged)} onPress={() => void start()} />
      {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
      {replacing ? <Button variant="quiet" title="Keep current connection" onPress={() => setReplacing(false)} /> : null}
    </Card> : null}
    <ThemedText variant="small">{t('whatsappPrivacy')}</ThemedText>
  </StackScreen>;
}
