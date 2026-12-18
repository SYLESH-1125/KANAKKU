import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { summarizeFinancialRows, type FinancialRow } from '@/api/financial-history';
import { getTransactionAssessmentSummaries, type AssuranceBatchSummary, type AssuranceSummary } from '@/api/transaction-assessment';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useFinancialHistory } from '@/hooks/use-financial-history';
import { spacing, useColors } from '@/theme';
import { formatMoney } from '@/utils/money';
import { compareHistory, inDateRange, periodBounds, validDateRange, type Period } from './history-filters';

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
  const token = useSession(s=>s.session?.token);
  const [assessments,setAssessments] = useState<Record<string,AssuranceSummary>>({});
  const [assessmentToken,setAssessmentToken] = useState<string|null>(null);
  const visibleAssessments = assessmentToken === token ? assessments : {};
  const [batchSummary,setBatchSummary] = useState<AssuranceBatchSummary|null>(null);
  const [summaryScopeCount,setSummaryScopeCount] = useState(0);
  const visibleSummary = assessmentToken === token ? batchSummary : null;
  const [checkDrilldown,setCheckDrilldown] = useState<{token:string;label:string;workIds:string[]}|null>(null);
  const visibleCheck = checkDrilldown?.token === token ? checkDrilldown : null;
  const [assessmentError,setAssessmentError] = useState(false);
  const [assuranceFilter,setAssuranceFilter] = useState<'all'|'higher'|'moderate'|'limited'|'contradictions'|'missing'|'pending'>('all');
  const [assuranceSort,setAssuranceSort] = useState<'recent'|'highest'|'lowest'|'unresolved'>('recent');
  useEffect(()=>{
    if(!token||!rows)return;
    let live=true;
    getTransactionAssessmentSummaries(token).then(result=>{if(live){setAssessments(Object.fromEntries(result.items.map(item=>[item.work_id,item])));setBatchSummary(result.summary);setSummaryScopeCount(result.summaryScopeCount);setAssessmentToken(token);setAssessmentError(false)}})
      .catch(()=>{if(live)setAssessmentError(true)});
    return()=>{live=false};
  },[token,rows]);
  const [selection, setSelection] = useState<{ routeFilter?: string; value: Filter }>({ routeFilter: params.filter, value: filters.some((item) => item.value === params.filter) ? params.filter as Filter : 'all' });
  const chosen = selection.routeFilter === params.filter ? selection.value : filters.some((item) => item.value === params.filter) ? params.filter as Filter : 'all';
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [period, setPeriod] = useState<Period>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('');
  const [extraFilters, setExtraFilters] = useState(false);
  const [start, end] = period === 'custom' ? [startDate, endDate] : periodBounds(period);
  const dateError = !validDateRange(start, end);
  const [occupation, setOccupation] = useState('');
  const [method, setMethod] = useState('');
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('newest');
  const [evidence, setEvidence] = useState<'all' | 'attached' | 'missing'>('all');
  const selected = (rows ?? []).filter((row) => {
    if (chosen === 'work' && row.kind !== 'WORK') return false;
    if (chosen === 'expenses' && row.kind !== 'EXPENSE') return false;
    if (chosen === 'pending' && (row.kind !== 'WORK' || !(row.pending_paise && row.pending_paise > 0))) return false;
    if (chosen === 'other' && row.kind !== 'MOVEMENT') return false;
    if (!dateError && !inDateRange(row, start, end)) return false;
    if (status && row.kind !== 'WORK') return false;
    if (status === 'full' && (row.pending_paise !== 0 || !(row.received_paise && row.received_paise > 0))) return false;
    if (status === 'partial' && (!(row.pending_paise && row.pending_paise > 0) || !(row.received_paise && row.received_paise > 0))) return false;
    if (status === 'due' && !(row.pending_paise && row.pending_paise > 0)) return false;
    if (occupation && row.occupation !== occupation) return false;
    if (method && !(row.payment_methods ?? []).includes(method)) return false;
    if (source && row.source !== source) return false;
    if (evidence !== 'all' && row.kind !== 'WORK') return false;
    if (evidence === 'attached' && !(row.evidence_count && row.evidence_count > 0)) return false;
    if (evidence === 'missing' && row.kind === 'WORK' && (row.evidence_count ?? 0) > 0) return false;
    if (assuranceFilter !== 'all' && row.kind === 'WORK') {
      const result=visibleAssessments[row.id];
      const score=result?.assurance_score;
      if (assuranceFilter==='higher' && (score==null || score<75)) return false;
      if (assuranceFilter==='moderate' && (score==null || score<50 || score>=75)) return false;
      if (assuranceFilter==='limited' && (score==null || score>=50)) return false;
      if (assuranceFilter==='contradictions' && !(result?.contradiction_count && result.contradiction_count>0)) return false;
      if (assuranceFilter==='missing' && !(result?.missing_evidence_count && result.missing_evidence_count>0)) return false;
      if (assuranceFilter==='pending' && !result?.assessment_pending) return false;
    }
    if (assuranceFilter !== 'all' && row.kind !== 'WORK') return false;
    if (visibleCheck && !visibleCheck.workIds.includes(row.id)) return false;
    return `${row.description} ${row.counterparty ?? ''} ${row.occupation ?? ''} ${(row.received_paise ?? row.amount_paise ?? 0) / 100}`.toLowerCase().includes(search.toLowerCase());
  }).sort((a, b) => compareHistory(a, b, sort));
  if (assuranceSort==='highest') selected.sort((a,b)=>(visibleAssessments[b.id]?.assurance_score??-1)-(visibleAssessments[a.id]?.assurance_score??-1));
  if (assuranceSort==='lowest') selected.sort((a,b)=>(visibleAssessments[a.id]?.assurance_score??101)-(visibleAssessments[b.id]?.assurance_score??101));
  if (assuranceSort==='unresolved') selected.sort((a,b)=>(visibleAssessments[b.id]?.contradiction_count??0)-(visibleAssessments[a.id]?.contradiction_count??0));
  const occupations = [...new Set((rows ?? []).map((row) => row.occupation).filter((value): value is string => Boolean(value)))];
  const shown = summarizeFinancialRows(selected);
  const workAssessments=Object.values(visibleAssessments);
  const scored=workAssessments.filter(a=>a.assurance_score!=null);
  const average=scored.length?Math.round(scored.reduce((n,a)=>n+(a.assurance_score??0),0)/scored.length):null;
  return <Screen title="History" subtitle="Saved work, payments and other money">
    <View style={{ gap: spacing.md }}>
      <Button title="Add financial activity" onPress={() => router.push('/add')} />
      <Field label="Find customer, work or occupation" value={search} onChangeText={setSearch} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {filters.map((item) => <Button key={item.value} variant={chosen === item.value ? 'secondary' : 'quiet'}
          title={item.label} onPress={() => setSelection({ routeFilter: params.filter, value: item.value })} />)}
      </View>
      <Button variant="secondary" title={`Filters and sort · ${[period !== 'all', status, occupation, method, source, evidence !== 'all'].filter(Boolean).length} active`} onPress={() => setFiltersOpen(true)} />
      {dateError ? <ThemedText accessibilityRole="alert">Enter valid dates with the start before the end. Date filtering is not applied yet.</ThemedText> : null}
      <Modal visible={filtersOpen} transparent animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <Pressable accessibilityLabel="Close filters" accessibilityRole="button" style={{ flex: 1 }} onPress={() => setFiltersOpen(false)} />
          <View style={{ maxHeight: '82%', backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.md, paddingBottom: insets.bottom + spacing.md }}>
            <ThemedText variant="heading" role="heading">Filter your history</ThemedText>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
              <ThemedText variant="bodyStrong">Activity dates</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {([['all', 'All dates'], ['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month'], ['previous', 'Previous month'], ['custom', 'Custom']] as [Period, string][]).map(([value, label]) => <Button key={value} title={label} variant={period === value ? 'secondary' : 'quiet'} onPress={() => setPeriod(value)} />)}
              </View>
              {period === 'custom' ? <><Field label="From (YYYY-MM-DD), inclusive" value={startDate} onChangeText={setStartDate} /><Field label="Through (YYYY-MM-DD), inclusive" value={endDate} onChangeText={setEndDate} /></> : null}
              {dateError ? <ThemedText accessibilityRole="alert">Check both dates and put the earlier date first.</ThemedText> : null}
              <ThemedText variant="small">Dates select work or movement activity. Work totals include later payments against that work.</ThemedText>
              <ThemedText variant="bodyStrong">Sort records</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {[['newest', 'Newest'], ['oldest', 'Oldest'], ['received', 'Highest received'], ['pending', 'Highest due'], ['work', 'Highest work value']].map(([value, label]) => <Button key={value} variant={sort === value ? 'secondary' : 'quiet'} title={label} onPress={() => setSort(value)} />)}
              </View>
              <Button variant="quiet" title={extraFilters ? 'Hide detailed filters' : 'Occupation, payment, status and source'} onPress={() => setExtraFilters(!extraFilters)} />
              {extraFilters ? <>
              <ThemedText variant="bodyStrong">Settlement status</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {[['', 'Any status'], ['full', 'Fully received'], ['partial', 'Partly received'], ['due', 'Outstanding']].map(([value, label]) => <Button key={value} title={label} variant={status === value ? 'secondary' : 'quiet'} onPress={() => setStatus(value)} />)}
              </View>
              <ThemedText variant="bodyStrong">Source</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {['', ...new Set((rows ?? []).map((row) => row.source))].map((value) => <Button key={value} variant={source === value ? 'secondary' : 'quiet'} title={value || 'All sources'} onPress={() => setSource(value)} />)}
              </View>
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
              <ThemedText variant="bodyStrong">Transaction assurance</ThemedText>
              <View style={{ flexDirection:'row', flexWrap:'wrap', gap:spacing.xs }}>
                {(['all','higher','moderate','limited','contradictions','missing','pending'] as const).map(value=><Button key={value} variant={assuranceFilter===value?'secondary':'quiet'} title={{all:'Any',higher:'Higher (75–100)',moderate:'Moderate (50–74)',limited:'Limited (<50)',contradictions:'Contradictions',missing:'Missing evidence',pending:'Assessment pending'}[value]} onPress={()=>setAssuranceFilter(value)} />)}
              </View>
              <ThemedText variant="bodyStrong">Sort work</ThemedText>
              <View style={{flexDirection:'row',flexWrap:'wrap',gap:spacing.xs}}>{(['recent','highest','lowest','unresolved'] as const).map(value=><Button key={value} variant={assuranceSort===value?'secondary':'quiet'} title={{recent:'Recent',highest:'Highest assurance',lowest:'Lowest assurance',unresolved:'Most unresolved'}[value]} onPress={()=>setAssuranceSort(value)} />)}</View>
              <ThemedText variant="small">Bands describe documentation for this demo. They are not credit or fraud categories.</ThemedText>
              </> : null}
              <Button title="Show matching records" disabled={dateError} onPress={() => setFiltersOpen(false)} />
              <Button variant="quiet" title="Clear extra filters" onPress={() => { setPeriod('all'); setStartDate(''); setEndDate(''); setStatus(''); setOccupation(''); setMethod(''); setSource(''); setEvidence('all'); setSort('newest'); setAssuranceFilter('all'); setAssuranceSort('recent'); setCheckDrilldown(null); }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
      {rows !== null ? <Card><ThemedText variant="small">{selected.length} matching records · all selected dates</ThemedText>
        <ThemedText>Known work value: {formatMoney(shown.workPaise)}{shown.unknownWorkCount ? ` · ${shown.unknownWorkCount} work values unknown` : ''}</ThemedText>
        <ThemedText>Received for work: {formatMoney(shown.receivedPaise)}</ThemedText>
        <ThemedText>Money still due: {formatMoney(shown.pendingPaise)}{shown.unknownPendingCount ? ` · ${shown.unknownPendingCount} unknown` : ''}</ThemedText>
        <ThemedText>Expenses: {formatMoney(shown.expensesPaise)}</ThemedText>
        {method ? <ThemedText variant="small">These work totals include every payment method on the matching work records.</ThemedText> : null}
      </Card> : null}
      {!!workAssessments.length&&<Card><ThemedText variant="heading">Overall transaction analysis</ThemedText>
        <ThemedText>{scored.length} scored · {workAssessments.length-scored.length} withheld · average {average==null?'unavailable':`${average}/100`}</ThemedText>
        <ThemedText variant="small">Average uses scored work only. Open a work record for its three dimensions and 12 checks.</ThemedText>
        {visibleSummary&&<>
          <ThemedText variant="small">Dimension averages {workAssessments.length>summaryScopeCount?`for ${summaryScopeCount} most recent work records`:'for all listed work'}</ThemedText>
          <ThemedText>Plausibility {visibleSummary.dimension_averages.P==null?'—':`${visibleSummary.dimension_averages.P}/100`} · Authenticity {visibleSummary.dimension_averages.A==null?'—':`${visibleSummary.dimension_averages.A}/100`} · Evidence {visibleSummary.dimension_averages.E==null?'—':`${visibleSummary.dimension_averages.E}/100`}</ThemedText>
          {visibleSummary.common_missing_checks.length>0&&<ThemedText variant="bodyStrong">Common missing checks</ThemedText>}
          {visibleSummary.common_missing_checks.map(item=><Button key={item.id} variant="quiet" title={`${item.id.replaceAll('_',' ')} · ${item.count} work records`} onPress={()=>{setCheckDrilldown({token:token??'',label:item.id.replaceAll('_',' '),workIds:item.work_ids});setAssuranceFilter('all');setSelection({routeFilter:params.filter,value:'work'})}} />)}
          <ThemedText variant="small">{visibleSummary.band_note}</ThemedText>
        </>}
        {visibleCheck&&<Button variant="secondary" title={`Showing ${visibleCheck.label} · clear`} onPress={()=>setCheckDrilldown(null)} />}
        <Button variant="quiet" title="Review lower assurance work" onPress={()=>{setCheckDrilldown(null);setAssuranceFilter('limited');setSelection({routeFilter:params.filter,value:'work'})}} />
      </Card>}
      {error ? <Card tone="yellow"><ThemedText accessibilityRole="alert">Could not refresh saved records. Try again when connected.</ThemedText></Card> : null}
      {assessmentError&&<ThemedText variant="small">Transaction assurance is temporarily unavailable. Work records remain accessible.</ThemedText>}
      {rows === null ? <ThemedText>Loading saved records…</ThemedText> : selected.length === 0 ?
        <Card><ThemedText>{rows.length === 0 ? 'No saved financial activity yet.' : 'No records match these filters.'}</ThemedText></Card> :
        selected.map((row) => <HistoryRow key={`${row.kind}-${row.id}`} row={row} assessment={visibleAssessments[row.id]} />)}
      <Button variant="secondary" title={busy ? 'Refreshing…' : 'Refresh'} disabled={busy} onPress={() => void reload()} />
      <Card><ThemedText variant="bodyStrong">Previous records on this phone</ThemedText>
        <ThemedText variant="small">These older device records are separate from the saved work shown above. They are not added to these totals.</ThemedText>
        <Button variant="quiet" title="Open device records" onPress={() => router.push('/activity')} /></Card>
    </View>
  </Screen>;
}

function HistoryRow({ row, assessment }: { row: FinancialRow; assessment?: AssuranceSummary }) {
  const amount = row.kind === 'WORK' ? row.received_paise ?? 0 : row.amount_paise ?? 0;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${row.counterparty || row.description}`}
      style={{ flex: 1, minHeight: 48, gap: spacing.xs }}
      onPress={() => router.push({ pathname: row.kind === 'WORK' ? '/work/[id]' : '/financial/[id]', params: { id: row.id } })}>
    <ThemedText variant="bodyStrong">{row.counterparty ? `${row.counterparty} · ` : ''}{row.description}</ThemedText>
    <ThemedText>{row.kind === 'WORK' ? `Received ${formatMoney(amount)}` : `${row.kind === 'EXPENSE' ? 'Expense' : 'Money movement'} ${formatMoney(amount)}`}</ThemedText>
    {row.kind === 'WORK' ? <ThemedText variant="small">Work {row.work_value_paise === null ? 'amount unknown' : formatMoney(row.work_value_paise ?? 0)} · Due {row.pending_paise === null ? 'unknown' : formatMoney(row.pending_paise ?? 0)} · {row.evidence_count ? 'Receipt attached' : 'No receipt attached'}</ThemedText> : null}
    <ThemedText variant="small">{row.occupation ?? row.category ?? row.kind} · {row.activity_date ?? row.created_at.slice(0, 10)} · {row.source}</ThemedText>
    </Pressable>
    {row.kind === 'WORK' ? <Pressable accessibilityRole="button" accessibilityLabel={`Analyze ${row.counterparty || row.description}`}
      style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => router.push({ pathname: '/work/[id]', params: { id: row.id, assessment: '1' } })}>
      <Icon name="file" size={24} /><ThemedText variant="small">{assessment?.assurance_score == null ? '�' : `${assessment.assurance_score}/100`}</ThemedText><ThemedText variant="small">Analysis</ThemedText>
    </Pressable> : null}
  </View>;
}
