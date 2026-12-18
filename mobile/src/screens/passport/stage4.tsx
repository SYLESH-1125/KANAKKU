import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useSession } from '@/account/session';
import { createGrant, listClarifications, listGrants, passportPreview, respondClarification, revokeGrant, type Clarification, type CreatedGrant, type Grant } from '@/api/stage4';
import { downloadReportPdf, type ReportPreview } from '@/api/stage3';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Choices } from '@/components/choices';
import { Detail } from '@/components/detail';
import { Field } from '@/components/field';
import { ManyChoices } from '@/components/many-choices';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';
import { sharePdf } from '@/utils/share-pdf';

const allSections = [
  ['worker_profile', 'Basic profile'], ['occupation_breakdown', 'Occupations'], ['income_overview', 'Income summary'],
  ['financial_observations', 'Financial analysis'], ['monthly_income', 'Monthly history'], ['expenses', 'Expenses'],
  ['cash_flow', 'Cash flow'], ['outstanding_payments', 'Pending collections'], ['income_stability', 'Income stability'],
  ['seasonality', 'Seasonality'], ['evidence_summary', 'Evidence summary'], ['unresolved_findings', 'Financial discrepancies'],
  ['authorized_household_summary', 'Authorized household information'],
] as const;
type Section = (typeof allSections)[number][0];
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function Stage4Passport() {
  const token = useSession(s => s.session?.token);
  const [months, setMonths] = useState<'3' | '6' | '12' | '24'>('6');
  const [sections, setSections] = useState<Section[]>(['worker_profile', 'income_overview', 'financial_observations', 'occupation_breakdown', 'monthly_income', 'expenses', 'cash_flow', 'outstanding_payments', 'income_stability', 'evidence_summary', 'unresolved_findings']);
  const [recipient, setRecipient] = useState('Demo Financial Reviewer');
  const [purpose, setPurpose] = useState('Financial review');
  const [expiry, setExpiry] = useState<'24' | '72' | '168'>('24');
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [clarifications, setClarifications] = useState<Clarification[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<CreatedGrant | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = new Date();
  const end = iso(today);
  const start = iso(new Date(today.getFullYear(), today.getMonth() - Number(months) + 1, 1));
  const valid = !!token && sections.length > 0 && !!recipient.trim() && !!purpose.trim();
  const refresh = async () => {
    if (!token) return;
    const [g, c] = await Promise.all([listGrants(token), listClarifications(token)]);
    setGrants(g); setClarifications(c);
  };
  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([listGrants(token), listClarifications(token)])
      .then(([g, c]) => { if (active) { setGrants(g); setClarifications(c); } })
      .catch(() => { if (active) setError('Could not load sharing history.'); });
    return () => { active = false; };
  }, [token]);
  const invalidatePreview = () => { setPreview(null); setCreated(null); setConsent(false); };
  const showPreview = async () => {
    if (!valid || !token) return;
    setBusy(true); setError('');
    try { setPreview(await passportPreview(token, start, end, sections)); }
    catch { setError('Could not prepare the passport preview.'); }
    finally { setBusy(false); }
  };
  const grant = async () => {
    if (!valid || !token || !preview || !consent) return;
    setBusy(true); setError('');
    try {
      setCreated(await createGrant(token, { recipient: recipient.trim(), purpose: purpose.trim(), sections, start, end, expires_in_hours: Number(expiry), consent: true }));
      await refresh();
      setConsent(false);
    } catch { setError('Could not create secure access.'); }
    finally { setBusy(false); }
  };
  const exportPdf = async () => {
    if (!token || !preview) return;
    setBusy(true);
    try {
      if (Platform.OS !== 'web') {
        const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
        const html = `<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#17365d}section{margin:18px 0}td{padding:6px;border-bottom:1px solid #ccd8e8}</style></head><body><h1>KANAKKU Financial Passport</h1><p>${escape(start)} to ${escape(end)} · Snapshot ${preview.source_snapshot_version}</p>${preview.sections.map(s => `<section><h2>${escape(s.title)}</h2><table>${s.rows.map(r => `<tr>${r.map(v => `<td>${escape(v)}</td>`).join('')}</tr>`).join('')}</table></section>`).join('')}<h2>Limitations</h2>${preview.limitations.map(v => `<p>${escape(v)}</p>`).join('')}<p>${escape(preview.disclaimer)}</p></body></html>`;
        await sharePdf(html, 'KANAKKU Financial Passport');
        return;
      }
      const bytes = await downloadReportPdf(token, start, end, sections);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'kanakku-financial-passport.pdf'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setError('Could not export PDF.'); }
    finally { setBusy(false); }
  };
  const accessUrl = created?.url || created?.access_url;
  return <StackScreen>
    <ThemedText>Choose what a reviewer can see. Your recorded financial history remains under your control.</ThemedText>
    <Choices label="Reporting period" value={months} onChange={v => { setMonths(v); invalidatePreview(); }} options={[{ value: '3', label: '3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }, { value: '24', label: '24 months' }]} />
    <ThemedText variant="small">{start} to {end}</ThemedText>
    <ManyChoices label="Information to share" value={sections} onChange={v => { setSections(v); invalidatePreview(); }} options={allSections.map(([value, label]) => ({ value, label }))} />
    <Field label="Intended recipient" value={recipient} onChangeText={v => { setRecipient(v); invalidatePreview(); }} maxLength={100} />
    <Field label="Purpose" value={purpose} onChangeText={v => { setPurpose(v); invalidatePreview(); }} maxLength={120} />
    <Choices label="Access expires after" value={expiry} onChange={v => { setExpiry(v); invalidatePreview(); }} options={[{ value: '24', label: '1 day' }, { value: '72', label: '3 days' }, { value: '168', label: '7 days' }]} />
    <Button title="Preview selected information" onPress={showPreview} disabled={!valid || busy} />
    {preview && <>
      <ThemedText variant="heading">Financial passport preview</ThemedText>
      {preview.demo_synthetic && <ThemedText variant="small">Synthetic demonstration account · illustrative financial records</ThemedText>}
      <ThemedText variant="small">Snapshot {preview.source_snapshot_version} · Generated {preview.generated_at}</ThemedText>
      {preview.sections.map(section => <Card key={section.key}><ThemedText variant="bodyStrong">{section.title}</ThemedText>{section.rows.map((row, i) => <Detail key={`${section.key}-${i}`} label={row[0]} value={row.slice(1).join(' · ')} />)}</Card>)}
      <Card tone="yellow"><ThemedText variant="bodyStrong">Coverage and limits</ThemedText>{preview.limitations.map((line, i) => <ThemedText key={i}>{line}</ThemedText>)}<ThemedText variant="small">{preview.disclaimer}</ThemedText><ThemedText variant="small">This is a record of information in KANAKKU. It is not a bank statement, government certificate, salary slip or loan approval.</ThemedText></Card>
      <Button variant="secondary" title="Export my PDF" onPress={exportPdf} disabled={busy} />
      <ManyChoices label="Explicit consent" value={consent ? ['yes'] : []} onChange={v => setConsent(v.includes('yes'))} options={[{ value: 'yes', label: 'I authorize this recipient to view exactly the selected information until expiry or revocation.' }]} />
      <Button title="Generate secure access" onPress={grant} disabled={!consent || busy} />
    </>}
    {created && accessUrl && <Card><ThemedText variant="heading">Access created</ThemedText><ThemedText variant="small">Share this private link with the intended recipient. A link does not verify institutional identity.</ThemedText><View style={{ alignItems: 'center', padding: spacing.md }}><QRCode value={accessUrl} size={180} /></View><ThemedText selectable>{accessUrl}</ThemedText><Button title="Share access link" onPress={() => Share.share({ message: accessUrl })} /><ThemedText variant="small">Expires {created.expires_at}. Revocation stops future access but cannot retrieve documents already downloaded.</ThemedText></Card>}
    {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    <ThemedText variant="heading">Sharing and access history</ThemedText>
    <Button variant="quiet" title="Refresh history" onPress={() => refresh().catch(() => setError('Could not refresh history.'))} />
    {grants.length ? grants.map(item => <Card key={item.id}><ThemedText variant="bodyStrong">{item.recipient}</ThemedText><ThemedText>{item.purpose}</ThemedText><ThemedText variant="small">{item.start} to {item.end} · Expires {item.expires_at}</ThemedText><ThemedText variant="small">{item.revoked_at ? 'Revoked' : 'Active'} · {item.access_count ?? 0} accesses</ThemedText>{!item.revoked_at && <Button variant="secondary" title="Revoke access" onPress={async () => { if (!token) return; try { await revokeGrant(token, item.id); await refresh(); } catch { setError('Could not revoke access.'); } }} />}</Card>) : <ThemedText>No sharing grants yet.</ThemedText>}
    <ThemedText variant="heading">Reviewer questions</ThemedText>
    {clarifications.length ? clarifications.map(item => <Card key={item.id}><ThemedText>{item.question}</ThemedText>{item.response || item.declined_at ? <ThemedText variant="small">{item.response || 'Declined'}</ThemedText> : <><Field label="Your response" value={answers[item.id] || ''} onChangeText={v => setAnswers(a => ({ ...a, [item.id]: v }))} /><Button title="Send response" disabled={!answers[item.id]?.trim()} onPress={async () => { if (!token) return; try { await respondClarification(token, item.id, answers[item.id].trim()); await refresh(); } catch { setError('Could not send response.'); } }} /><Button variant="quiet" title="Decline request" onPress={async () => { if (!token) return; try { await respondClarification(token, item.id, '', true); await refresh(); } catch { setError('Could not decline request.'); } }} /></>}</Card>) : <ThemedText>No reviewer questions yet.</ThemedText>}
  </StackScreen>;
}
