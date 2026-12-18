import { router } from 'expo-router';
import { View } from 'react-native';

import { summarizeFinancialRows } from '@/api/financial-history';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useFinancialHistory } from '@/hooks/use-financial-history';
import { useProfile } from '@/profile/profile';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

export function FinancialHome() {
  const profile = useProfile();
  const { rows, error, busy, reload } = useFinancialHistory();
  const totals = summarizeFinancialRows(rows ?? []);
  return <Screen title={profile.name ? `Hello, ${profile.name}` : 'Your money'}
      subtitle="Your reported financial activity" picture={<Character pose="face" height={54} width={54} />}
      action={<Button variant="quiet" title="Profile" onPress={() => router.push('/profile')} />}>
    <View style={{ gap: spacing.md }}>
      {error ? <Card tone="yellow"><ThemedText accessibilityRole="alert">Could not refresh your saved records. These amounts may be out of date.</ThemedText><Button title="Try again" onPress={() => void reload()} /></Card> : null}
      {rows === null ? <ThemedText>Loading saved financial activity…</ThemedText> : <>
        <Card tone="lime"><ThemedText variant="small">Money reported received · all recorded dates</ThemedText>
          <ThemedText variant="figure">{formatMoney(totals.receivedPaise)}</ThemedText>
          <ThemedText variant="small">Reported by you; supporting records are assessed separately.</ThemedText></Card>
        <Card><ThemedText>Work value: {formatMoney(totals.workPaise)}{totals.unknownWorkCount ? ` + ${totals.unknownWorkCount} unknown` : ''}</ThemedText>
          <ThemedText>Money still due: {formatMoney(totals.pendingPaise)}{totals.unknownPendingCount ? ` + ${totals.unknownPendingCount} unknown` : ''}</ThemedText>
          <ThemedText>Business expenses: {formatMoney(totals.expensesPaise)}</ThemedText>
          {totals.deductionsPaise > 0 ? <ThemedText>Platform deductions: {formatMoney(totals.deductionsPaise)}</ThemedText> : null}</Card>
        <Button title="Tell us about your work" onPress={() => router.push('/stage1')} />
        <Button variant="secondary" title="Add another money activity" onPress={() => router.push('/add')} />
        <View style={{ gap: spacing.sm }}>
          <Button variant="secondary" title="Add work manually" onPress={() => router.push('/stage1')} />
          <Button variant="secondary" title="Collect money still due" onPress={() => router.push('/history?filter=pending')} />
          <Button variant="secondary" title="Record an expense" onPress={() => router.push('/stage1-other')} />
        </View>
        <Card><ThemedText variant="heading">Recent activity</ThemedText>
          {rows.length === 0 ? <ThemedText>Your first work or payment will appear here after you save it.</ThemedText> :
            rows.slice(0, 3).map((row) => <Button key={row.id} variant="quiet"
              title={`${row.counterparty ? `${row.counterparty} · ` : ''}${row.description} · ${row.kind === 'WORK' ? formatMoney(row.received_paise ?? 0) : formatMoney(row.amount_paise ?? 0)}`}
              onPress={() => row.kind === 'WORK' ? router.push({ pathname: '/work/[id]', params: { id: row.id } }) : router.push('/history')} />)}
          <Button variant="secondary" title="View all history" onPress={() => router.push('/history')} /></Card>
        <Button variant="secondary" title="Income Inbox" onPress={() => router.push('/stage2')} />
        <Button variant="quiet" title="See how your income is supported" onPress={() => router.push('/stage2-graph')} />
      </>}
      {busy && rows !== null ? <ThemedText variant="small">Refreshing…</ThemedText> : null}
    </View>
  </Screen>;
}
