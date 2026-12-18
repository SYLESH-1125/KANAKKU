import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { useSession } from '@/account/session';
import { completeVerification, type VerificationStatus } from '@/api/digilocker';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

const failureMessages: Record<string, string> = {
  DOCUMENT_NOT_FOUND: 'No synthetic e-Shram card was found for this identity.',
  DOCUMENT_INACTIVE: 'The synthetic card is inactive.',
  IDENTITY_MISMATCH: 'The selected identity and synthetic card do not match.',
  UAN_ALREADY_LINKED: 'This synthetic UAN is already linked to another demo account.',
  PROVIDER_UNAVAILABLE: 'The simulated document provider is unavailable.',
  PROVIDER_TIMEOUT: 'The simulated document provider timed out.',
  DOCUMENT_INVALID: 'The synthetic document is invalid.',
  UAN_INVALID: 'The synthetic UAN is invalid.',
};

export default function VerificationCallback() {
  const { sessionId, state, code } = useLocalSearchParams<{ sessionId: string; state: string; code: string }>();
  const token = useSession((s) => s.session?.token);
  const router = useRouter();
  const [result, setResult] = useState<VerificationStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !sessionId || !state || !code) return;
    completeVerification(token, sessionId, state, code).then(setResult).catch(() => setError('Verification could not be completed. The code may have expired or been used.'));
  }, [token, sessionId, state, code]);

  return <Screen title="e-Shram Verification">
    <Card><ThemedText variant="bodyStrong">Demo Environment · Simulated Verification</ThemedText>
      {!result && !error ? <ThemedText>Retrieving and checking the synthetic document…</ThemedText> : null}
      {result?.status === 'VERIFIED_DEMO' ? <>
        <ThemedText variant="bodyStrong">✓ e-Shram Verified (Demo)</ThemedText>
        <ThemedText>{result.fullName} · {result.maskedUan}</ThemedText>
        <ThemedText>{result.occupation} · {result.state}</ThemedText>
        <ThemedText>Checked: {result.verifiedAt ? new Date(result.verifiedAt).toLocaleString('en-IN') : 'Unknown'}</ThemedText>
        <ThemedText>Reference: {result.referenceId}</ThemedText>
        <ThemedText>Verification method: DigiLocker Simulation</ThemedText>
      </> : result ? <ThemedText role="alert">Verification Failed: {failureMessages[result.failureReason ?? ''] ?? 'The synthetic document could not be verified.'}</ThemedText> : null}
      {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    </Card>
    <Button title="Continue" onPress={() => router.replace('/digilocker')} />
  </Screen>;
}
