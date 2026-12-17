import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';

import { useSession } from '@/account/session';
import { attachEvidence } from '@/api/stage1';
import { Button } from '@/components/button';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';

export function Stage2EvidenceScreen() {
  const { workId, claimId, claimVersion } = useLocalSearchParams<{
    workId?: string; claimId?: string; claimVersion?: string;
  }>();
  const token = useSession((state) => state.session)?.token;
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const version = Number(claimVersion);
  const targetId = claimId || workId;
  const valid = !!targetId && Number.isInteger(version) && version > 0;

  const upload = async () => {
    if (!token || !valid || !targetId) return;
    setBusy(true);
    setError('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      await attachEvidence(token, targetId, asset.uri, asset.fileName ?? 'supporting-image.jpg',
        asset.mimeType ?? null, claimId ? 'PAYMENT_CLAIM' : 'WORK_EVENT', version);
      setSaved(true);
    } catch {
      setError('Upload was not confirmed. Your claim is unchanged; retry when connected.');
    } finally { setBusy(false); }
  };

  return <StackScreen>
    <View style={{ gap: spacing.md }}>
      <ThemedText variant="title" role="heading">Add supporting evidence</ThemedText>
      <ThemedText>The original claim stays unchanged. OCR observations and any discrepancy will appear after reassessment.</ThemedText>
      {!token ? <ThemedText>Sign in to attach evidence.</ThemedText> : null}
      {!valid ? <ThemedText accessibilityRole="alert">Open this page from an Income Inbox action.</ThemedText> : null}
      {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
      {saved ? <ThemedText>Evidence saved. Stage 2 will reassess the linked record.</ThemedText> :
        <Button title="Choose receipt image" onPress={() => void upload()} disabled={!token || !valid} loading={busy} />}
      {workId ? <Button variant="secondary" title="View updated TrustGraph" onPress={() => router.replace({ pathname: '/stage2-graph', params: { workId } })} /> : null}
      <Button variant="quiet" title="Back to Income Inbox" onPress={() => router.replace('/stage2')} />
    </View>
  </StackScreen>;
}
