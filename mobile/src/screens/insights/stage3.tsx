import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { useSession } from '@/account/session';
import { askKanakku, getIntelligence, getStage3Report, type Intelligence } from '@/api/stage3';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chips } from '@/components/chips';
import { Detail } from '@/components/detail';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { sharePdf } from '@/utils/share-pdf';

const rupees = (p: number | null | undefined) => p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] || c));
type Period = 'month' | 'week' | 'day' | 'custom';

export function Stage3Insights() {
  const token = useSession(s => s.session?.token);
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('month');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [data, setData] = useState<Intelligence | null>(null);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const today = new Date();
  const autoEnd = iso(today);
  const autoStart = period === 'day' ? autoEnd : period === 'week'
    ? iso(new Date(today.getTime() - 6 * 86400000)) : iso(new Date(today.getFullYear(), today.getMonth(), 1));
  const from = period === 'custom' ? start : autoStart;
  const to = period === 'custom' ? end : autoEnd;
  useEffect(() => {
    if (!token || !from || !to) return;
    let live = true;
    getIntelligence(token, from, to).then(result => { if (live) { setData(result); setError(''); } })
      .catch(() => { if (live) setError('Could not load financial intelligence. Try again.'); });
    return () => { live = false; };
  }, [token, from, to]);
  const ask = async () => {
    if (!token || !question.trim() || !from || !to) return;
    setBusy(true);
    try { const result = await askKanakku(token, question.trim(), from, to); setAnswer(result.answer); }
    catch { setAnswer('Could not answer right now. Please try again.'); }
    finally { setBusy(false); }
  };
  const report = async () => {
    if (!token || !data) return;
    setBusy(true);
    try {
      const r = await getStage3Report(token, from, to);
      const d = r.intelligence;
      const rows = [
        ['Work value', rupees(d.overview.work_value_paise)], ['Received', rupees(d.overview.received_paise)],
        ['Pending', rupees(d.overview.pending_paise)], ['Business expenses', rupees(d.overview.business_expenses_paise)],
        ['Personal expenses', rupees(d.overview.personal_expenses_paise)], ['Business cash flow', rupees(d.overview.net_business_cash_flow_paise)],
      ];
      const html = `<html><head><style>body{font-family:Arial;color:#17365d;padding:32px}h1{color:#124c9c}table{border-collapse:collapse;width:100%}td,th{padding:9px;border-bottom:1px solid #ccd8e8;text-align:left}small{color:#52657c}</style></head><body><h1>KANAKKU Income Report</h1><small>Worker self report · ${esc(from)} to ${esc(to)} · ${esc(r.report_date)} · ${esc(r.snapshot_version)}</small><h2>Financial summary</h2><table>${rows.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table><h2>Monthly receipts</h2><table>${d.months.map(m => `<tr><td>${esc(m.month)}</td><td>${esc(rupees(m.received_paise))}</td></tr>`).join('')}</table><h2>Occupations</h2><table>${Object.entries(d.occupations).map(([name,v]) => `<tr><td>${esc(name)}</td><td>${esc(rupees(v.received_paise))}</td></tr>`).join('')}</table><h2>Evidence and gaps</h2><p>Canonical all-time receipts: ${esc(rupees(d.reconciliation.established_canonical_receipts_paise))}. Unresolved payment identities: ${d.reconciliation.unresolved_payment_identity_count}.</p><ul>${[...d.missing_information,...d.reconciliation.limitations].map(x=>`<li>${esc(x)}</li>`).join('')}</ul><small>Private customer details excluded. Recorded figures are not proof of unrecorded income.</small></body></html>`;
      await sharePdf(html, 'KANAKKU Income Report');
    } catch { setError('Could not generate the report.'); }
    finally { setBusy(false); }
  };
  const o = data?.overview;
  return <Screen title="Insights" subtitle="Income intelligence from your recorded work">
    <Chips label="Reporting period" value={period} onChange={setPeriod} options={[
      {value:'day',label:'Today'},{value:'week',label:'7 days'},{value:'month',label:'This month'},{value:'custom',label:'Custom'}]} />
    {period === 'custom' && <Card><ThemedText>Dates (YYYY-MM-DD)</ThemedText>
      <TextInput value={start} onChangeText={setStart} placeholder="Start" accessibilityLabel="Start date" />
      <TextInput value={end} onChangeText={setEnd} placeholder="End" accessibilityLabel="End date" /></Card>}
    {error ? <Card><ThemedText>{error}</ThemedText></Card> : null}
    {o && data ? <>
      <Card><ThemedText variant="heading">Financial overview</ThemedText>
        <Detail label="Work value" value={rupees(o.work_value_paise)} />
        <Detail label="Received" value={rupees(o.received_paise)} />
        <Detail label="Pending" value={rupees(o.pending_paise)} />
        <Detail label="Business expenses" value={rupees(o.business_expenses_paise)} />
        <Detail label="Personal expenses" value={rupees(o.personal_expenses_paise)} />
        <Detail label="Business cash flow" value={rupees(o.net_business_cash_flow_paise)} />
        <Detail label="Recorded remaining" value={rupees(o.recorded_remaining_cash_flow_paise)} />
        <Detail label="Active earning days" value={String(o.active_earning_days)} />
      </Card>
      <Card><ThemedText variant="heading">Income and expenses by month</ThemedText>
        {data.months.length ? data.months.map(m => <View key={m.month}>
          <Detail label={m.month} value={`${rupees(m.received_paise)} in · ${rupees(m.business_expenses_paise)} out`} />
        </View>) : <ThemedText>No dated records in this period.</ThemedText>}</Card>
      <Card><ThemedText variant="heading">Ask KANAKKU</ThemedText>
        <TextInput value={question} onChangeText={setQuestion} placeholder="How much did I earn? / எனக்கு எவ்வளவு பாக்கி?" accessibilityLabel="Financial question" multiline />
        <Button title={busy ? 'Working…' : 'Ask'} onPress={ask} />
        {answer ? <ThemedText>{answer}</ThemedText> : null}</Card>
      <Card><ThemedText variant="heading">Occupations</ThemedText>
        {Object.entries(data.occupations).map(([name,v]) => <Detail key={name} label={name} value={`${rupees(v.received_paise)} received · ${rupees(v.pending_paise)} pending`} />)}</Card>
      <Card><ThemedText variant="heading">Income consistency</ThemedText>
        <Detail label="Average recorded month" value={rupees(data.stability.average_recorded_monthly_paise)} />
        <Detail label="Median recorded month" value={rupees(data.stability.median_recorded_monthly_paise)} />
        <ThemedText>{data.stability.seasonality}</ThemedText></Card>
      <Card><ThemedText variant="heading">Collection opportunities</ThemedText>
        {data.collections.slice(0,5).map(c => <Button key={c.id} variant="quiet" title={`${rupees(c.pending_paise)} pending${c.partial?' · partially paid':''}${c.overdue?' · overdue':''}`} onPress={() => router.push(`/financial/${c.id}`)} />)}
        {!data.collections.length && <ThemedText>No pending work payments recorded for this period.</ThemedText>}</Card>
      <Card><ThemedText variant="heading">Financial readiness</ThemedText>
        <Detail label="Recorded earning months" value={String(data.readiness.income_history)} />
        <Detail label="Pending discrepancies" value={String(data.readiness.pending_discrepancies)} />
        {data.missing_information.map((m,i) => <ThemedText key={i}>{m}</ThemedText>)}</Card>
      <Button title={preview ? 'Hide report preview' : 'Preview income report'} onPress={() => setPreview(!preview)} />
      {preview && <Card><ThemedText variant="heading">Income report preview</ThemedText>
        <ThemedText>{from} to {to} · customer details excluded</ThemedText>
        <Detail label="Received" value={rupees(o.received_paise)} />
        <Detail label="Business expenses" value={rupees(o.business_expenses_paise)} />
        <Detail label="Pending" value={rupees(o.pending_paise)} />
        <ThemedText>{data.missing_information.join(' ')}</ThemedText>
        <Button title={busy ? 'Preparing…' : 'Export PDF'} onPress={report} />
      </Card>}
      <Button variant="secondary" title="See TrustGraph" onPress={() => router.push('/stage2-graph')} />
    </> : null}
  </Screen>;
}
