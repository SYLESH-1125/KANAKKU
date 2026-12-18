import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useSession } from '@/account/session';
import { askKanakku, downloadReportPdf, getIntelligence, getReportPreview, type Intelligence, type ReportPreview } from '@/api/stage3';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chips } from '@/components/chips';
import { Detail } from '@/components/detail';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { pdfFailureMessage, savePdfBytes, sharePdfBytes } from '@/utils/share-pdf';
import { spacing, useColors } from '@/theme';

const rupees = (p: number | null | undefined) => p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
type Period = 'month' | 'previous' | 'three' | 'six' | 'twelve' | 'week' | 'day' | 'custom' | 'demo';
const sections = ['Worker profile', 'Overview', 'Financial analysis', 'Monthly income', 'Occupations', 'Expenses', 'Cash flow', 'Stability', 'Seasonality', 'Outstanding', 'Evidence', 'Findings', 'Documentation readiness', 'Transaction documentation', 'Recorded loan information', 'TrustGraph summary', 'Household summary'] as const;
type Section = typeof sections[number];
const sectionKeys: Record<Section,string> = {'Worker profile':'worker_profile',Overview:'income_overview','Financial analysis':'financial_observations','Monthly income':'monthly_income',Occupations:'occupation_breakdown',Expenses:'expenses','Cash flow':'cash_flow',Stability:'income_stability',Seasonality:'seasonality',Outstanding:'outstanding_payments',Evidence:'evidence_summary',Findings:'unresolved_findings','Documentation readiness':'documentation_readiness','Transaction documentation':'transaction_documentation','Recorded loan information':'loan_information','TrustGraph summary':'trustgraph_summary','Household summary':'authorized_household_summary'};

export function Stage3Insights() {
  const token = useSession(s => s.session?.token);
  const demoPhone = useSession(s => s.session?.phone);
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('month');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [data, setData] = useState<Intelligence | null>(null);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [answerSources, setAnswerSources] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [chosen, setChosen] = useState<Section[]>(sections.filter(x=>x!=='Household summary'&&x!=='Transaction documentation'));
  const [reportPreview,setReportPreview] = useState<ReportPreview|null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const colors = useColors();
  const today = new Date();
  const autoEnd = iso(today);
  const autoStart = period === 'demo' ? '2025-01-01' : period === 'day' ? autoEnd : period === 'week'
    ? iso(new Date(today.getTime() - 6 * 86400000)) : period === 'previous'
    ? iso(new Date(today.getFullYear(), today.getMonth()-1, 1)) : iso(new Date(today.getFullYear(), today.getMonth()-(period==='three'?2:period==='six'?5:period==='twelve'?11:0), 1));
  const from = period === 'custom' ? start : autoStart;
  const to = period === 'demo' ? '2026-12-31' : period === 'custom' ? end : period === 'previous' ? iso(new Date(today.getFullYear(),today.getMonth(),0)) : autoEnd;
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
    try { const result = await askKanakku(token, question.trim(), from, to); setAnswer(result.answer); setAnswerSources(result.supporting_work_ids); }
    catch { setAnswer('Could not answer right now. Please try again.'); }
    finally { setBusy(false); }
  };
  const report = async (mode: 'share' | 'save') => {
    if (!token || !data || !chosen.length) return;
    setBusy(true);
    try {
      const bytes = await downloadReportPdf(token, from, to, chosen.map(x => sectionKeys[x]));
      if (mode === 'share') await sharePdfBytes(bytes, 'KANAKKU Income Report', 'kanakku-income-report.pdf');
      else await savePdfBytes(bytes, 'KANAKKU Income Report', 'kanakku-income-report.pdf');
    } catch (failure) { setError(pdfFailureMessage(failure)); }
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
  const recentYear = data?.months.at(-1)?.month.slice(0,4);
  const chartMonths = data?.months.length && data.months.length > 12 && recentYear
    ? data.months.filter(m => m.month.startsWith(recentYear)) : data?.months || [];
  const yearTotals = Object.entries((data?.months || []).reduce<Record<string,{received:number;months:number}>>((all,m)=>{
    const year=m.month.slice(0,4); const item=all[year]||{received:0,months:0};
    item.received+=m.received_paise;item.months+=1;all[year]=item;return all;
  },{})).sort(([a],[b])=>a.localeCompare(b));
  const matchedMonths = chartMonths.map(m=>({current:m,prior:data?.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)}))
    .filter((pair): pair is {current:typeof chartMonths[number];prior:typeof chartMonths[number]}=>Boolean(pair.prior));
  const matchedCurrent = matchedMonths.reduce((sum,p)=>sum+p.current.received_paise,0);
  const matchedPrior = matchedMonths.reduce((sum,p)=>sum+p.prior.received_paise,0);
  return <Screen title="Insights" subtitle="Income intelligence from your recorded work">
    <Chips label="Reporting period" value={period} onChange={v=>{setPeriod(v);setData(null);setLoading(true);setReportPreview(null)}} options={[
      {value:'day',label:'Today'},{value:'week',label:'7 days'},{value:'month',label:'This month'},
      {value:'previous',label:'Last month'},{value:'three',label:'3 months'},{value:'six',label:'6 months'},
      {value:'twelve',label:'12 months'},{value:'custom',label:'Custom'}]} />
    {__DEV__ && demoPhone === '+919000000004' && <Button variant="secondary" title="View full demo history" onPress={()=>{setPeriod('demo');setData(null);setLoading(true);setReportPreview(null)}} />}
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
        <ThemedText variant="small">Blue: received · pale blue: same month last year · yellow: business expenses. Recorded months only.</ThemedText>
        {chartMonths.length ? chartMonths.map(m => <View key={m.month} accessible accessibilityLabel={`${m.month}: received ${rupees(m.received_paise)}, business expenses ${rupees(m.business_expenses_paise)}${data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)?`, previous year received ${rupees(data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)?.received_paise)}`:''}`}>
          <View style={styles.chartRow}><ThemedText variant="small" style={styles.month}>{m.month.slice(2)}</ThemedText><View style={styles.bars}>
            <View style={[styles.bar,{backgroundColor:colors.brand,width:`${Math.max(2,100*m.received_paise/Math.max(1,...data.months.map(v=>Math.max(v.received_paise,v.business_expenses_paise))))}%`}]} />
            {data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)&&<View style={[styles.bar,{backgroundColor:colors.brandSoft,width:`${Math.max(2,100*(data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)?.received_paise||0)/Math.max(1,...data.months.map(v=>Math.max(v.received_paise,v.business_expenses_paise))))}%`}]} />}
            <View style={[styles.bar,{backgroundColor:colors.yellowDeep,width:`${Math.max(2,100*m.business_expenses_paise/Math.max(1,...data.months.map(v=>Math.max(v.received_paise,v.business_expenses_paise))))}%`}]} />
          </View><ThemedText variant="small" style={styles.amount}>{rupees(m.received_paise)}</ThemedText></View>
          {data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)&&<ThemedText variant="small">Previous year: {rupees(data.months.find(other=>other.month===`${Number(m.month.slice(0,4))-1}${m.month.slice(4)}`)?.received_paise)}</ThemedText>}
          {!!m.record_ids.length && <Button variant="quiet" title={`Open ${m.month} work records`} onPress={()=>router.push(`/financial/${m.record_ids[0]}`)} />}
        </View>) : <ThemedText>No dated records in this period.</ThemedText>}</Card>
      {yearTotals.length>1&&<Card><ThemedText variant="heading">Recorded year comparison</ThemedText>
        {yearTotals.map(([year,v])=><Detail key={year} label={`${year} · ${v.months} recorded months`} value={rupees(v.received)} />)}
        {matchedMonths.length>0&&<ThemedText variant="small">Across {matchedMonths.length} matched calendar months: {rupees(matchedCurrent)} received in the later year, compared with {rupees(matchedPrior)} in the preceding year.</ThemedText>}
        <ThemedText variant="small">Year totals describe recorded months only. Compare matched calendar months when coverage differs; unrecorded months are not zero income.</ThemedText>
      </Card>}
      <Card><ThemedText variant="heading">Ask KANAKKU</ThemedText>
        <TextInput value={question} onChangeText={setQuestion} placeholder="How much did I earn? / எனக்கு எவ்வளவு பாக்கி?" accessibilityLabel="Financial question" multiline />
        <Button title={busy ? 'Working…' : 'Ask'} onPress={ask} />
        {answer ? <ThemedText>{answer}</ThemedText> : null}
        {answerSources.length>0&&<Button variant="quiet" title="Review supporting records" onPress={()=>router.push('/history')} />}</Card>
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
      <Card><ThemedText variant="heading">Historical seasonality</ThemedText>
        {data.seasonality?.supported && data.seasonality.observations.length
          ? data.seasonality.observations.map((x,i)=><ThemedText key={i}>{x.explanation}</ThemedText>)
          : <ThemedText>{data.seasonality?.explanation || 'More comparable dated history is needed to identify repeated patterns.'}</ThemedText>}
        <ThemedText variant="small">These are descriptive patterns in recorded history, not forecasts.</ThemedText>
      </Card>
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
        {reportPreview?.demo_synthetic && <ThemedText variant="small">Synthetic demonstration account · illustrative financial records</ThemedText>}
        {reportPreview?.sections.map(s=><View key={s.key}><ThemedText variant="heading">{s.title}</ThemedText>{s.rows.map((r,i)=><Detail key={i} label={r[0]||'Record'} value={r.slice(1).join(' · ')||'—'} />)}</View>)}
        <Detail label="Received" value={rupees(o.received_paise)} />
        <Detail label="Business expenses" value={rupees(o.business_expenses_paise)} />
        <Detail label="Pending" value={rupees(o.pending_paise)} />
        <ThemedText>{data.missing_information.join(' ')}</ThemedText>
        <ThemedText variant="small">This is a worker-recorded report, not an audited statement or lender certificate.</ThemedText>
        <Button title={busy ? 'Preparing…' : 'Share PDF'} onPress={() => void report('share')} disabled={!chosen.length} />
        <Button variant="secondary" title="Save PDF" onPress={() => void report('save')} disabled={!chosen.length||busy} />
        <ThemedText variant="small">On a phone, Save PDF opens your Files or save destination picker. On the web, it downloads the PDF.</ThemedText>
        <ThemedText variant="small">If browser file sharing is unavailable, the PDF opens in a new tab so you can share it from your browser.</ThemedText>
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
