import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useSession } from '@/account/session';
import { askKanakku, downloadReportPdf, getIntelligence, getReportPreview, getStage3Report, type Intelligence, type ReportPreview } from '@/api/stage3';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chips } from '@/components/chips';
import { Detail } from '@/components/detail';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { sharePdf } from '@/utils/share-pdf';
import { spacing, useColors } from '@/theme';

const rupees = (p: number | null | undefined) => p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] || c));
type Period = 'month' | 'previous' | 'three' | 'six' | 'twelve' | 'week' | 'day' | 'custom';
const sections = ['Overview', 'Monthly income', 'Occupations', 'Expenses', 'Cash flow', 'Stability', 'Seasonality', 'Outstanding', 'Evidence', 'Findings'] as const;
type Section = typeof sections[number];
const sectionKeys: Record<Section,string> = {Overview:'income_overview','Monthly income':'monthly_income',Occupations:'occupation_breakdown',Expenses:'expenses','Cash flow':'cash_flow',Stability:'income_stability',Seasonality:'seasonality',Outstanding:'outstanding_payments',Evidence:'evidence_summary',Findings:'unresolved_findings'};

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
  const [chosen, setChosen] = useState<Section[]>([...sections]);
  const [reportPreview,setReportPreview] = useState<ReportPreview|null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const colors = useColors();
  const today = new Date();
  const autoEnd = iso(today);
  const autoStart = period === 'day' ? autoEnd : period === 'week'
    ? iso(new Date(today.getTime() - 6 * 86400000)) : period === 'previous'
    ? iso(new Date(today.getFullYear(), today.getMonth()-1, 1)) : iso(new Date(today.getFullYear(), today.getMonth()-(period==='three'?2:period==='six'?5:period==='twelve'?11:0), 1));
  const from = period === 'custom' ? start : autoStart;
  const to = period === 'custom' ? end : period === 'previous' ? iso(new Date(today.getFullYear(),today.getMonth(),0)) : autoEnd;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  useEffect(() => {
    if (!token || !valid) return;
    let live = true;
    getIntelligence(token, from, to).then(result => { if (live) { setData(result); setError(''); } })
      .catch(() => { if (live) setError('Could not load financial intelligence. Try again.'); })
      .finally(() => {if(live)setLoading(false)});
    return () => { live = false; };
  }, [token, from, to, valid, retry]);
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
      if (Platform.OS === 'web') {
        const bytes = await downloadReportPdf(token,from,to,chosen.map(x=>sectionKeys[x]));
        const blob = new Blob([bytes],{type:'application/pdf'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');link.href=url;link.download='kanakku-income-report.pdf';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        return;
      }
      const r = await getStage3Report(token, from, to);
      const d = r.intelligence;
      const rows = [
        ['Work value', rupees(d.overview.work_value_paise)], ['Received', rupees(d.overview.received_paise)],
        ['Pending', rupees(d.overview.pending_paise)], ['Business expenses', rupees(d.overview.business_expenses_paise)],
        ['Personal expenses', rupees(d.overview.personal_expenses_paise)], ['Business cash flow', rupees(d.overview.net_business_cash_flow_paise)],
      ];
      const table = (name: Section, body: string) => chosen.includes(name) ? `<section><h2>${name}</h2><table>${body}</table></section>` : '';
      const line = (a:string,b:string) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`;
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:18mm}body{font-family:Arial,'Noto Sans Tamil',sans-serif;color:#17365d;font-size:11pt}h1{color:#124c9c}h2{border-bottom:2px solid #c9d9f0}table{border-collapse:collapse;width:100%}td{padding:9px;border-bottom:1px solid #ccd8e8;text-align:left}section{break-inside:avoid;margin:20px 0}small{color:#52657c}</style></head><body><h1>KANAKKU Income Report</h1><small>Worker self report · ${esc(from)} to ${esc(to)} · ${esc(r.report_date)} · ${esc(r.snapshot_version)}</small>
      ${table('Overview',rows.map(x=>line(x[0],x[1])).join(''))}
      ${table('Monthly income',d.months.map(m=>line(m.month,rupees(m.received_paise))).join(''))}
      ${table('Occupations',Object.entries(d.occupations).map(([name,v])=>line(name,rupees(v.received_paise))).join(''))}
      ${table('Expenses',line('Business',rupees(d.overview.business_expenses_paise))+line('Personal',rupees(d.overview.personal_expenses_paise)))}
      ${table('Cash flow',line('Business',rupees(d.overview.net_business_cash_flow_paise))+line('Recorded remaining',rupees(d.overview.recorded_remaining_cash_flow_paise)))}
      ${table('Stability',line('Average recorded month',rupees(d.stability.average_recorded_monthly_paise))+line('Median recorded month',rupees(d.stability.median_recorded_monthly_paise)))}
      ${table('Seasonality',line('Historical analysis',d.stability.seasonality))}
      ${table('Outstanding',d.collections.map(c=>line(c.date||'Undated',rupees(c.pending_paise))).join(''))}
      ${table('Evidence',line('Established all-time receipts',rupees(d.reconciliation.established_canonical_receipts_paise))+line('Unresolved payment identities',String(d.reconciliation.unresolved_payment_identity_count)))}
      ${table('Findings',[...d.missing_information,...d.reconciliation.limitations].map((x,i)=>line(`Finding ${i+1}`,x)).join(''))}
      <small>Private customer details excluded. Recorded information may be incomplete. This is not an audited statement or lender certificate.</small></body></html>`;
      await sharePdf(html, 'KANAKKU Income Report');
    } catch { setError('Could not generate the report.'); }
    finally { setBusy(false); }
  };
  const showPreview = async()=>{
    if(!token||!valid||!chosen.length)return;
    setPreview(true);setBusy(true);
    try {setReportPreview(await getReportPreview(token,from,to,chosen.map(x=>sectionKeys[x])))}
    catch {setError('Could not load report preview.')}
    finally {setBusy(false)}
  };
  const o = data?.overview;
  return <Screen title="Insights" subtitle="Income intelligence from your recorded work">
    <Chips label="Reporting period" value={period} onChange={v=>{setPeriod(v);setData(null);setLoading(true);setReportPreview(null)}} options={[
      {value:'day',label:'Today'},{value:'week',label:'7 days'},{value:'month',label:'This month'},
      {value:'previous',label:'Last month'},{value:'three',label:'3 months'},{value:'six',label:'6 months'},
      {value:'twelve',label:'12 months'},{value:'custom',label:'Custom'}]} />
    {period === 'custom' && <Card><ThemedText>Dates (YYYY-MM-DD)</ThemedText>
      <TextInput value={start} onChangeText={v=>{setStart(v);setData(null);setLoading(true);setReportPreview(null)}} placeholder="Start" accessibilityLabel="Start date" />
      <TextInput value={end} onChangeText={v=>{setEnd(v);setData(null);setLoading(true);setReportPreview(null)}} placeholder="End" accessibilityLabel="End date" />
      {!valid&&<ThemedText>Enter a valid start and end date.</ThemedText>}</Card>}
    {loading&&valid&&<ActivityIndicator accessibilityLabel="Loading insights" color={colors.brand} />}
    {error ? <Card><ThemedText>{error}</ThemedText><Button title="Retry" onPress={()=>{setLoading(true);setRetry(v=>v+1)}} /></Card> : null}
    {o && data && !loading ? <>
      <Card><ThemedText variant="heading">Financial overview</ThemedText>
        <Detail label="Work value" value={rupees(o.work_value_paise)} />
        <Detail label="Received" value={rupees(o.received_paise)} />
        <Detail label="Pending" value={rupees(o.pending_paise)} />
        <Detail label="Business expenses" value={rupees(o.business_expenses_paise)} />
        <Detail label="Personal expenses" value={rupees(o.personal_expenses_paise)} />
        <Detail label="Business cash flow" value={rupees(o.net_business_cash_flow_paise)} />
        <Detail label="Platform deductions" value={rupees(o.platform_deductions_paise)} />
        <Detail label="Recorded remaining" value={rupees(o.recorded_remaining_cash_flow_paise)} />
        <Detail label="Active earning days" value={String(o.active_earning_days)} />
        <Button variant="quiet" title="View financial records" onPress={()=>router.push('/history')} />
      </Card>
      <Card><ThemedText variant="heading">Income and expenses by month</ThemedText>
        <ThemedText variant="small">Blue: received · yellow: business expenses. Recorded months only.</ThemedText>
        {data.months.length ? data.months.slice(-12).map(m => <View key={m.month} accessible accessibilityLabel={`${m.month}: received ${rupees(m.received_paise)}, expenses ${rupees(m.business_expenses_paise)}`}>
          <View style={styles.chartRow}><ThemedText variant="small" style={styles.month}>{m.month.slice(2)}</ThemedText><View style={styles.bars}>
            <View style={[styles.bar,{backgroundColor:colors.brand,width:`${Math.max(2,100*m.received_paise/Math.max(1,...data.months.map(v=>Math.max(v.received_paise,v.business_expenses_paise))))}%`}]} />
            <View style={[styles.bar,{backgroundColor:colors.yellowDeep,width:`${Math.max(2,100*m.business_expenses_paise/Math.max(1,...data.months.map(v=>Math.max(v.received_paise,v.business_expenses_paise))))}%`}]} />
          </View><ThemedText variant="small" style={styles.amount}>{rupees(m.received_paise)}</ThemedText></View>
        </View>) : <ThemedText>No dated records in this period.</ThemedText>}</Card>
      <Card><ThemedText variant="heading">Ask KANAKKU</ThemedText>
        <TextInput value={question} onChangeText={setQuestion} placeholder="How much did I earn? / எனக்கு எவ்வளவு பாக்கி?" accessibilityLabel="Financial question" multiline />
        <Button title={busy ? 'Working…' : 'Ask'} onPress={ask} />
        {answer ? <ThemedText>{answer}</ThemedText> : null}</Card>
      <Card><ThemedText variant="heading">Occupations</ThemedText>
        {Object.entries(data.occupations).map(([name,v]) => <View key={name}><Detail label={name} value={`${rupees(v.received_paise)} received · ${rupees(v.pending_paise)} pending`} />
          {data.occupation_insights?.[name]?.average_order_value_paise!=null&&<Detail label="Average order value" value={rupees(data.occupation_insights[name].average_order_value_paise)} />}
          {data.occupation_insights?.[name]?.net_settlement_paise!=null&&<Detail label="Net platform settlement" value={rupees(data.occupation_insights[name].net_settlement_paise)} />}
          {data.occupation_insights?.[name]?.missing_detail&&<ThemedText variant="small">{data.occupation_insights[name].missing_detail}</ThemedText>}
          {v.record_ids.length>0&&<Button variant="quiet" title={`Open ${name} work`} onPress={()=>router.push(`/financial/${v.record_ids[0]}`)} />}</View>)}</Card>
      <Card><ThemedText variant="heading">Income consistency</ThemedText>
        <Detail label="Average recorded month" value={rupees(data.stability.average_recorded_monthly_paise)} />
        <Detail label="Median recorded month" value={rupees(data.stability.median_recorded_monthly_paise)} />
        <ThemedText>{data.stability.seasonality}</ThemedText></Card>
      {!!data.seasonality?.observations.length&&<Card><ThemedText variant="heading">Repeated historical patterns</ThemedText>
        {data.seasonality.observations.map((x,i)=><ThemedText key={i}>{x.explanation}</ThemedText>)}</Card>}
      <Card><ThemedText variant="heading">Collection opportunities</ThemedText>
        {data.collections.slice(0,5).map(c => <Button key={c.id} variant="quiet" title={`${rupees(c.pending_paise)} pending${c.partial?' · partially paid':''}${c.overdue?' · overdue':''}`} onPress={() => router.push(`/financial/${c.id}`)} />)}
        {!data.collections.length && <ThemedText>No pending work payments recorded for this period.</ThemedText>}</Card>
      <Card><ThemedText variant="heading">Financial readiness</ThemedText>
        <Detail label="Recorded earning months" value={String(data.readiness.income_history)} />
        <Detail label="Pending discrepancies" value={String(data.readiness.pending_discrepancies)} />
        {data.readiness.indicators?.map((v,i)=><View key={i}><Detail label={v.name} value={v.state} /><ThemedText variant="small">{v.detail}</ThemedText></View>)}
        {data.missing_information.map((m,i) => <ThemedText key={i}>{m}</ThemedText>)}</Card>
      <Button title={preview ? 'Hide report preview' : 'Create income report'} onPress={() => setPreview(!preview)} />
      {preview && <Card><ThemedText variant="heading">Income report preview</ThemedText>
        <ThemedText>{from} to {to} · customer details excluded</ThemedText>
        <ThemedText variant="small">Include sections</ThemedText>
        <View style={styles.sections}>{sections.map(name=><Pressable key={name} role="checkbox" aria-checked={chosen.includes(name)} onPress={()=>{setChosen(old=>old.includes(name)?old.filter(x=>x!==name):[...old,name]);setReportPreview(null)}} style={[styles.chip,{backgroundColor:chosen.includes(name)?colors.brandSoft:colors.paper}]}><ThemedText variant="small">{chosen.includes(name)?'✓ ':''}{name}</ThemedText></Pressable>)}</View>
        <Button variant="secondary" title="Preview selected sections" onPress={showPreview} disabled={!chosen.length} />
        {reportPreview?.sections.map(s=><View key={s.key}><ThemedText variant="heading">{s.title}</ThemedText>{s.rows.map((r,i)=><Detail key={i} label={r[0]||'Record'} value={r.slice(1).join(' · ')||'—'} />)}</View>)}
        <Detail label="Received" value={rupees(o.received_paise)} />
        <Detail label="Business expenses" value={rupees(o.business_expenses_paise)} />
        <Detail label="Pending" value={rupees(o.pending_paise)} />
        <ThemedText>{data.missing_information.join(' ')}</ThemedText>
        <ThemedText variant="small">This is a worker-recorded report, not an audited statement or lender certificate.</ThemedText>
        <Button title={busy ? 'Preparing…' : 'Generate PDF'} onPress={report} disabled={!chosen.length} />
      </Card>}
      <Button variant="secondary" title="See TrustGraph" onPress={() => router.push('/stage2-graph')} />
    </> : null}
  </Screen>;
}

const styles=StyleSheet.create({
  chartRow:{flexDirection:'row',alignItems:'center',gap:spacing.sm,minHeight:38},
  month:{width:45},bars:{flex:1,gap:3},bar:{height:7,minWidth:2,borderRadius:4},amount:{width:90,textAlign:'right'},
  sections:{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm},chip:{borderRadius:10,padding:spacing.sm},
});
