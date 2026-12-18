import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { ApiError } from '@/api/client';
import { initiateVerification, verificationStatus, type VerificationStatus } from '@/api/digilocker';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

export default function DigiLockerEntry() {
  const router = useRouter();
  const token = useSession((s) => s.session?.token);
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    if (token) verificationStatus(token).then(setStatus).catch((e) => setError(e instanceof ApiError && e.code === 'MOCK_DISABLED' ? 'This simulation is disabled. Enable it only in local development.' : 'Could not load verification status.'));
  }, [token]));

  async function start() {
    if (!token || busy) return;
    setBusy(true); setError('');
    try {
      const session = await initiateVerification(token);
      router.push({ pathname: '/digilocker/mock', params: { sessionId: session.sessionId, state: session.state } });
    } catch { setError('Could not start simulated verification. Try again.'); }
    finally { setBusy(false); }
  }

  return <Screen title="e-Shram Verification">
    <Card><ThemedText variant="bodyStrong">Demo Environment · Simulated Verification</ThemedText>
      <ThemedText>This retrieves a synthetic e-Shram card with explicit consent. It does not contact DigiLocker or verify real government records.</ThemedText></Card>
    <Card><ThemedText variant="bodyStrong">Current status</ThemedText>
      <ThemedText>{status?.status === 'VERIFIED_DEMO' ? 'e-Shram Verified (Demo)' : status?.status === 'PENDING' ? 'Verification Pending' : status?.status === 'FAILED' ? 'Verification Failed' : status?.status === 'EXPIRED' ? 'Verification Expired' : 'Not Verified'}</ThemedText>
      {status?.status === 'VERIFIED_DEMO' ? <>
        <ThemedText>{status.fullName} · {status.maskedUan}</ThemedText>
        <ThemedText>{status.occupation} · {status.state}</ThemedText>
        <ThemedText>{status.method}</ThemedText>
        <ThemedText>Reference: {status.referenceId}</ThemedText>
        <ThemedText>Checked: {status.verifiedAt ? new Date(status.verifiedAt).toLocaleString('en-IN') : 'Unknown'}</ThemedText>
      </> : null}</Card>
    <ThemedText>Only the selected synthetic name, occupation, state and masked UAN are saved. This demo status never grants benefits, eligibility or privileged access.</ThemedText>
    {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    <Button title="Verify with DigiLocker" loading={busy} disabled={!token || error.includes('disabled')} onPress={start} />
    <Button title="Continue" variant="secondary" onPress={() => router.replace('/(tabs)/profile')} />
  </Screen>;
}
