import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { type FinancialRow } from '@/api/financial-history';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useFinancialHistory } from '@/hooks/use-financial-history';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

type Filter = 'all' | 'work' | 'expenses' | 'pending' | 'other';
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'work', label: 'Work' },
  { value: 'expenses', label: 'Expenses' }, { value: 'pending', label: 'Money due' },
  { value: 'other', label: 'Other money' },
];

export function FinancialHistoryScreen() {
  const params = useLocalSearchParams<{ filter?: string }>();
  const { rows, error, busy, reload } = useFinancialHistory();
  const [chosen, setChosen] = useState<Filter>(params.filter === 'pending' ? 'pending' : 'all');
  const [search, setSearch] = useState('');
  const selected = (rows ?? []).filter((row) => {
    if (chosen === 'work' && row.kind !== 'WORK') return false;
    if (chosen === 'expenses' && row.kind !== 'EXPENSE') return false;
    if (chosen === 'pending' && (row.kind !== 'WORK' || !(row.pending_paise && row.pending_paise > 0))) return false;
    if (chosen === 'other' && row.kind !== 'MOVEMENT') return false;
    return `${row.description} ${row.counterparty ?? ''} ${row.occupation ?? ''}`.toLowerCase().includes(search.toLowerCase());
  });
  return <Screen title="History" subtitle="Saved work, payments and other money">
    <View style={{ gap: spacing.md }}>
      <Button title="Add financial activity" onPress={() => router.push('/add')} />
      <Field label="Find customer, work or occupation" value={search} onChangeText={setSearch} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {filters.map((item) => <Button key={item.value} variant={chosen === item.value ? 'secondary' : 'quiet'}
          title={item.label} onPress={() => setChosen(item.value)} />)}
      </View>
      {error ? <Card tone="yellow"><ThemedText accessibilityRole="alert">Could not refresh saved records. Try again when connected.</ThemedText></Card> : null}
      {rows === null ? <ThemedText>Loading saved records…</ThemedText> : selected.length === 0 ?
        <Card><ThemedText>{rows.length === 0 ? 'No saved financial activity yet.' : 'No records match these filters.'}</ThemedText></Card> :
        selected.map((row) => <HistoryRow key={`${row.kind}-${row.id}`} row={row} />)}
      <Button variant="secondary" title={busy ? 'Refreshing…' : 'Refresh'} disabled={busy} onPress={() => void reload()} />
      <Card><ThemedText variant="bodyStrong">Previous records on this phone</ThemedText>
        <ThemedText variant="small">These older device records are separate from the saved work shown above. They are not added to these totals.</ThemedText>
        <Button variant="quiet" title="Open device records" onPress={() => router.push('/activity')} /></Card>
    </View>
  </Screen>;
}

function HistoryRow({ row }: { row: FinancialRow }) {
  const amount = row.kind === 'WORK' ? row.received_paise ?? 0 : row.amount_paise ?? 0;
  return <Card><ThemedText variant="bodyStrong">{row.counterparty ? `${row.counterparty} · ` : ''}{row.description}</ThemedText>
    <ThemedText>{row.kind === 'WORK' ? `Received ${formatMoney(amount)}` : `${row.kind === 'EXPENSE' ? 'Expense' : 'Money movement'} ${formatMoney(amount)}`}</ThemedText>
    {row.kind === 'WORK' ? <ThemedText variant="small">Work {row.work_value_paise === null ? 'amount unknown' : formatMoney(row.work_value_paise ?? 0)} · Due {row.pending_paise === null ? 'unknown' : formatMoney(row.pending_paise ?? 0)}</ThemedText> : null}
    <ThemedText variant="small">{row.occupation ?? row.category ?? row.kind} · {row.activity_date ?? row.created_at.slice(0, 10)} · {row.source}</ThemedText>
    {row.kind === 'WORK' ? <Button variant="quiet" title="View transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: row.id } })} /> : null}
  </Card>;
}
