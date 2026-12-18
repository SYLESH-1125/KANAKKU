import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { useSession } from '@/account/session';
import { getOpportunities, getPreparations, putPreparation, type Opportunity, type Preparation } from '@/api/stage4';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { ManyChoices } from '@/components/many-choices';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';

const blank = (id: string): Preparation => ({ opportunity_id: id, saved: false, documents_ready: [], passport_prepared: false, official_route_opened: false, worker_reported_submission: false, worker_reported_follow_up: false, status_source: 'WORKER_REPORTED' });
export function OpportunitiesScreen() {
  const token = useSession(s => s.session?.token);
  const [age, setAge] = useState('');
  const [state, setState] = useState('');
  const [items, setItems] = useState<Opportunity[]>([]);
  const [progress, setProgress] = useState<Record<string, Preparation>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const [opportunities, preparations] = await Promise.all([getOpportunities(token, age, state), getPreparations(token)]);
      setItems(opportunities); setProgress(Object.fromEntries(preparations.map(p => [p.opportunity_id, p]))); setError('');
    } catch { setError('Could not load opportunities.'); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([getOpportunities(token), getPreparations(token)]).then(([opportunities, preparations]) => {
      if (!active) return;
      setItems(opportunities); setProgress(Object.fromEntries(preparations.map(p => [p.opportunity_id, p])));
    }).catch(() => { if (active) setError('Could not load opportunities.'); });
    return () => { active = false; };
  }, [token]);
  const update = async (id: string, patch: Partial<Preparation>) => {
    if (!token) return;
    const next = { ...(progress[id] || blank(id)), ...patch };
    try { const saved = await putPreparation(token, id, next); setProgress(old => ({ ...old, [id]: saved })); }
    catch { setError('Could not save your progress.'); }
  };
  return <StackScreen>
    <ThemedText>These are educational leads. Check official conditions before applying. A suggestion does not mean you qualify.</ThemedText>
    <Card><ThemedText variant="bodyStrong">Improve matches</ThemedText><Field label="Age (optional)" keyboardType="number-pad" value={age} onChangeText={setAge} /><Field label="State (optional)" value={state} onChangeText={setState} /><Button title="Update matches" onPress={load} disabled={busy || (!!age && (!/^\d+$/.test(age) || Number(age) > 120))} /></Card>
    {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    {items.map(item => {
      const p = progress[item.id] || blank(item.id);
      return <Card key={item.id}><ThemedText variant="heading">{item.name}</ThemedText><ThemedText variant="small">{item.category} · {item.status}</ThemedText><ThemedText>{item.description}</ThemedText>
        {item.why.map((line, i) => <ThemedText key={`why${i}`}>Why: {line}</ThemedText>)}
        {item.requirements_supported.map((line, i) => <ThemedText key={`yes${i}`} variant="small">Known: {line}</ThemedText>)}
        {item.information_needed.length ? <ThemedText variant="small">Still needed: {item.information_needed.join(', ')}</ThemedText> : null}
        {item.known_mismatches.map((line, i) => <ThemedText key={`no${i}`} variant="small">Requirement: {line}</ThemedText>)}
        <ThemedText variant="bodyStrong">Document checklist</ThemedText>
        <ManyChoices label={`${item.name} documents ready`} options={item.documents.map(d => ({ value: d, label: d }))} value={p.documents_ready} onChange={v => update(item.id, { documents_ready: v })} />
        <View style={{ gap: spacing.sm }}><Button variant="secondary" title={p.saved ? 'Remove from saved' : 'Save opportunity'} onPress={() => update(item.id, { saved: !p.saved })} />
          <Button variant="quiet" title="Prepare passport" onPress={() => { update(item.id, { passport_prepared: true }); router.push('/passport'); }} />
          <Button variant="quiet" title="Open official information" onPress={() => Linking.openURL(item.source).then(() => update(item.id, { official_route_opened: true })).catch(() => setError('Could not open official information.'))} />
          <ThemedText variant="small">{item.source_note}</ThemedText>
          <Button variant="quiet" title={p.worker_reported_submission ? 'Submission reported' : 'Mark that I submitted'} onPress={() => update(item.id, { worker_reported_submission: true })} />
          <Button variant="quiet" title={p.worker_reported_follow_up ? 'Follow-up reported' : 'Mark my follow-up'} onPress={() => update(item.id, { worker_reported_follow_up: true })} />
          <ThemedText variant="small">Progress is entered by you and is not verified by the program.</ThemedText></View>
      </Card>;
    })}
  </StackScreen>;
}
