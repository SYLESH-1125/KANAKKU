import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { summarizeFinancialRows, type FinancialRow } from '@/api/financial-history';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useFinancialHistory } from '@/hooks/use-financial-history';
import { spacing, useColors } from '@/theme';
import { formatMoney } from '@/utils/money';

type Filter = 'all' | 'work' | 'expenses' | 'pending' | 'other';
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'work', label: 'Work' },
  { value: 'expenses', label: 'Expenses' }, { value: 'pending', label: 'Money due' },
  { value: 'other', label: 'Other money' },
];

export function FinancialHistoryScreen() {
  const params = useLocalSearchParams<{ filter?: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { rows, error, busy, reload } = useFinancialHistory();
  const [selection, setSelection] = useState<{ routeFilter?: string; value: Filter }>({ routeFilter: params.filter, value: filters.some((item) => item.value === params.filter) ? params.filter as Filter : 'all' });
  const chosen = selection.routeFilter === params.filter ? selection.value : filters.some((item) => item.value === params.filter) ? params.filter as Filter : 'all';
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [datePrefix, setDatePrefix] = useState('');
  const [occupation, setOccupation] = useState('');
  const [method, setMethod] = useState('');
  const [evidence, setEvidence] = useState<'all' | 'attached' | 'missing'>('all');
  const selected = (rows ?? []).filter((row) => {
    if (chosen === 'work' && row.kind !== 'WORK') return false;
    if (chosen === 'expenses' && row.kind !== 'EXPENSE') return false;
    if (chosen === 'pending' && (row.kind !== 'WORK' || !(row.pending_paise && row.pending_paise > 0))) return false;
    if (chosen === 'other' && row.kind !== 'MOVEMENT') return false;
    if (datePrefix && !(row.activity_date ?? row.created_at).startsWith(datePrefix)) return false;
    if (occupation && row.occupation !== occupation) return false;
    if (method && !(row.payment_methods ?? []).includes(method)) return false;
    if (evidence !== 'all' && row.kind !== 'WORK') return false;
    if (evidence === 'attached' && !(row.evidence_count && row.evidence_count > 0)) return false;
    if (evidence === 'missing' && row.kind === 'WORK' && (row.evidence_count ?? 0) > 0) return false;
    return `${row.description} ${row.counterparty ?? ''} ${row.occupation ?? ''}`.toLowerCase().includes(search.toLowerCase());
  });
  const occupations = [...new Set((rows ?? []).map((row) => row.occupation).filter((value): value is string => Boolean(value)))];
  const shown = summarizeFinancialRows(selected);
  return <Screen title="History" subtitle="Saved work, payments and other money">
    <View style={{ gap: spacing.md }}>
      <Button title="Add financial activity" onPress={() => router.push('/add')} />
      <Field label="Find customer, work or occupation" value={search} onChangeText={setSearch} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {filters.map((item) => <Button key={item.value} variant={chosen === item.value ? 'secondary' : 'quiet'}
          title={item.label} onPress={() => setSelection({ routeFilter: params.filter, value: item.value })} />)}
      </View>
      <Button variant="secondary" title="Date, occupation and payment filters" onPress={() => setFiltersOpen(true)} />
      <Modal visible={filtersOpen} transparent animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <Pressable accessibilityLabel="Close filters" accessibilityRole="button" style={{ flex: 1 }} onPress={() => setFiltersOpen(false)} />
          <View style={{ maxHeight: '82%', backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.md, paddingBottom: insets.bottom + spacing.md }}>
            <ThemedText variant="heading" role="heading">Filter your history</ThemedText>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
              <Field label="Date (YYYY-MM or YYYY-MM-DD)" value={datePrefix} onChangeText={setDatePrefix} />
              <ThemedText variant="bodyStrong">Occupation</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {['', ...occupations].map((value) => <Button key={value || 'all'} variant={occupation === value ? 'secondary' : 'quiet'} title={value || 'All occupations'} onPress={() => setOccupation(value)} />)}
              </View>
              <ThemedText variant="bodyStrong">Payment method</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {['', 'CASH', 'UPI', 'BANK'].map((value) => <Button key={value || 'all'} variant={method === value ? 'secondary' : 'quiet'} title={value || 'All methods'} onPress={() => setMethod(value)} />)}
              </View>
              <ThemedText variant="bodyStrong">Supporting receipt</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {(['all', 'attached', 'missing'] as const).map((value) => <Button key={value} variant={evidence === value ? 'secondary' : 'quiet'} title={value === 'all' ? 'Any' : value === 'attached' ? 'Attached' : 'Not attached'} onPress={() => setEvidence(value)} />)}
              </View>
              <Button title="Show matching records" onPress={() => setFiltersOpen(false)} />
              <Button variant="quiet" title="Clear extra filters" onPress={() => { setDatePrefix(''); setOccupation(''); setMethod(''); setEvidence('all'); }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
      {rows !== null ? <Card><ThemedText variant="small">{selected.length} matching records · all selected dates</ThemedText>
        <ThemedText>Received for work: {formatMoney(shown.receivedPaise)}</ThemedText>
        <ThemedText>Money still due: {formatMoney(shown.pendingPaise)}{shown.unknownPendingCount ? ` · ${shown.unknownPendingCount} unknown` : ''}</ThemedText>
        <ThemedText>Expenses: {formatMoney(shown.expensesPaise)}</ThemedText>
        {method ? <ThemedText variant="small">These work totals include every payment method on the matching work records.</ThemedText> : null}
      </Card> : null}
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
    {row.kind === 'WORK' ? <ThemedText variant="small">Work {row.work_value_paise === null ? 'amount unknown' : formatMoney(row.work_value_paise ?? 0)} · Due {row.pending_paise === null ? 'unknown' : formatMoney(row.pending_paise ?? 0)} · {row.evidence_count ? 'Receipt attached' : 'No receipt attached'}</ThemedText> : null}
    <ThemedText variant="small">{row.occupation ?? row.category ?? row.kind} · {row.activity_date ?? row.created_at.slice(0, 10)} · {row.source}</ThemedText>
    <Button variant="quiet" title="View details" onPress={() => router.push({ pathname: row.kind === 'WORK' ? '/work/[id]' : '/financial/[id]', params: { id: row.id } })} />
  </Card>;
}
