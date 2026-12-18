import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { getFinancialHistory, type FinancialRow } from '@/api/financial-history';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

/** Worker-scoped detail for expense and other money rows. Work uses its richer detail route. */
export function MovementDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useSession((state) => state.session)?.token;
  const [row, setRow] = useState<FinancialRow | null>(null);
  const [problem, setProblem] = useState('');
  useFocusEffect(useCallback(() => {
    setRow(null);
    setProblem('');
    if (!token || !id) return;
    let active = true;
    void getFinancialHistory(token).then((rows) => {
      if (!active || useSession.getState().session?.token !== token) return;
      const found = rows.find((item) => item.id === id && item.kind !== 'WORK');
      if (found) setRow(found);
      else setProblem('This record is not available in your account.');
    }).catch(() => { if (active) setProblem('Could not load this record. Try again when connected.'); });
    return () => { active = false; };
  }, [id, token]));
  return <StackScreen><View style={{ gap: spacing.md }}>
    {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
    {!token ? <ThemedText>Sign in to view this record.</ThemedText> : null}
    {token && !row && !problem ? <ThemedText>Loading saved record…</ThemedText> : null}
    {row ? <><ThemedText variant="title" role="heading">{row.description}</ThemedText>
      <Card><ThemedText variant="heading">{row.kind === 'EXPENSE' ? 'Business expense' : 'Other money movement'}</ThemedText>
        <ThemedText variant="figure">{formatMoney(row.amount_paise ?? 0)}</ThemedText>
        <ThemedText>{row.category?.replaceAll('_', ' ') ?? 'Purpose not recorded'}</ThemedText>
        <ThemedText variant="small">{row.activity_date ?? row.created_at.slice(0, 10)} · {row.source}</ThemedText>
        {row.kind === 'MOVEMENT' ? <ThemedText variant="small">This movement is recorded separately from earned work income.</ThemedText> : null}</Card>
      <Button variant="secondary" title="View financial history" onPress={() => router.push('/history')} />
    </> : null}
  </View></StackScreen>;
}
