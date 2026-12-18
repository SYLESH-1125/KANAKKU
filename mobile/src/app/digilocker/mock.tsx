import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useSession } from '@/account/session';
import { ApiError } from '@/api/client';
import { cancelVerification, giveDemoConsent, sendDemoOtp, verifyDemoOtp } from '@/api/digilocker';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';

const people = [
  ['arun', 'Arun Kumar · succeeds'], ['lakshmi', 'Lakshmi Devi · succeeds'],
  ['rajesh', 'Rajesh Kumar · no card'], ['priya', 'Priya Sharma · inactive card'],
  ['suresh', 'Suresh Babu · mismatch'], ['karthik', 'Karthik Raj · provider unavailable'],
  ['timeout', 'Demo Timeout · network timeout'],
] as const;

const messages: Record<string, string> = {
  OTP_INVALID: 'That demo OTP is incorrect. Use 123456.',
  OTP_EXPIRED: 'The demo OTP expired. Request another.',
  OTP_ATTEMPTS: 'Too many attempts. Start a new verification.',
  OTP_WAIT: 'Wait for the resend countdown.',
  OTP_LIMIT: 'Too many requests in this session. Start again later.',
  SESSION_EXPIRED: 'This verification session expired. Start again.',
  SESSION_STATE: 'This step is no longer available. Start again.',
  OFFLINE: 'The local backend is unavailable. Check your connection and retry.',
};

export default function MockAuthorization() {
  const { sessionId, state } = useLocalSearchParams<{ sessionId: string; state: string }>();
  const router = useRouter();
  const token = useSession((s) => s.session?.token);
  const [identity, setIdentity] = useState('arun');
  const [step, setStep] = useState<'IDENTITY' | 'OTP' | 'CONSENT'>('IDENTITY');
  const [otp, setOtp] = useState('');
  const [mobile, setMobile] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [consented, setConsented] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(e instanceof ApiError ? (messages[e.code] ?? 'The simulated provider could not complete this step.') : 'The demo request failed.'); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!token || !sessionId) return;
    await run(async () => {
      const reply = await sendDemoOtp(token, sessionId, identity);
      setMobile(reply.maskedMobile); setCountdown(reply.resendAfterSeconds); setStep('OTP');
    });
  }
  async function verify() {
    if (!token || !sessionId) return;
    await run(async () => { await verifyDemoOtp(token, sessionId, otp); setStep('CONSENT'); });
  }
  async function decide(allow: boolean) {
    if (!token || !sessionId || !state) return;
    await run(async () => {
      const reply = await giveDemoConsent(token, sessionId, state, allow);
      if (!allow) { router.replace('/digilocker'); return; }
      router.replace({ pathname: '/digilocker/callback', params: { sessionId, state, code: reply.code ?? '' } });
    });
  }
  async function cancel() {
    if (token && sessionId) await cancelVerification(token, sessionId).catch(() => undefined);
    router.replace('/digilocker');
  }

  return <Screen title="Simulated DigiLocker">
    <Card><ThemedText variant="bodyStrong">Demo Environment · Not a government service</ThemedText>
      <ThemedText>Authenticate → Provide consent → Retrieve document → Verify → Complete</ThemedText></Card>
    {step === 'IDENTITY' ? <Card>
      <ThemedText variant="bodyStrong">Choose a synthetic identity</ThemedText>
      {people.map(([key, label]) => <Button key={key} title={`${identity === key ? '● ' : '○ '}${label}`} variant="secondary" disabled={busy} onPress={() => setIdentity(key)} />)}
      <Button title="Request Demo OTP" loading={busy} onPress={send} />
    </Card> : null}
    {step === 'OTP' ? <Card>
      <ThemedText variant="bodyStrong">Demo authentication for {mobile}</ThemedText>
      <ThemedText>Test OTP: 123456 · No SMS is sent</ThemedText>
      <Field label="Six-digit demo OTP" value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
      <Button title="Verify OTP" loading={busy} disabled={!/^\d{6}$/.test(otp)} onPress={verify} />
      <Button title={countdown ? `Resend in ${countdown}s` : 'Resend Demo OTP'} variant="secondary" disabled={countdown > 0 || busy} onPress={send} />
    </Card> : null}
    {step === 'CONSENT' ? <Card>
      <ThemedText variant="bodyStrong">Allow KANAKKU to retrieve a synthetic e-Shram Card?</ThemedText>
      <ThemedText>Purpose: suggest your occupation and demonstrate credential review. Issuer shown in this simulation: Ministry of Labour and Employment.</ThemedText>
      <ThemedText>Requested fields: full name, masked UAN, registration date, occupation, state and simulated document status.</ThemedText>
      <ThemedText>No real government records are accessed. You can deny access.</ThemedText>
      <Button title={consented ? '☑ I consent to this demo retrieval' : '☐ I consent to this demo retrieval'} variant="secondary" onPress={() => setConsented(!consented)} />
      <Button title="Allow Access" loading={busy} disabled={!consented} onPress={() => decide(true)} />
      <Button title="Deny Access" variant="secondary" disabled={busy} onPress={() => decide(false)} />
    </Card> : null}
    {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    <View style={{ marginTop: spacing.sm }}><Button title="Cancel and return" variant="quiet" onPress={cancel} /></View>
  </Screen>;
}
