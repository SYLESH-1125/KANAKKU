import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { useSession } from '@/account/session';
import { summarizeFinancialRows, type FinancialRow } from '@/api/financial-history';
import { getStage2Inbox, type InboxAction } from '@/api/stage2';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { DemoPersonaPortrait } from '@/demo/persona-portrait';
import { demoPersonaForPhone } from '@/demo/personas';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useFinancialHistory } from '@/hooks/use-financial-history';
import { useI18n } from '@/i18n';
import { useProfile } from '@/profile/profile';
import { spacing, useColors } from '@/theme';
import { formatMoney } from '@/utils/money';
import { WhatsAppDraftsSection } from '../whatsapp-drafts-section';
import { visibleInboxActions } from '../stage2/inbox-presentation';

function Metric({ label, value, destination }: { label: string; value: string; destination: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`}
    onPress={() => router.push(destination as never)}
    style={{ flexBasis: '45%', flexGrow: 1, minHeight: 48, paddingVertical: spacing.xs }}>
    <ThemedText variant="small">{label}</ThemedText>
    <ThemedText variant="bodyStrong">{value}</ThemedText>
  </Pressable>;
}

function ActivityRow({ row }: { row: FinancialRow }) {
  const work = row.kind === 'WORK';
  const value = work ? row.received_paise ?? 0 : row.amount_paise ?? 0;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`${row.counterparty || row.description}, ${formatMoney(value)}`}
    onPress={() => router.push({ pathname: work ? '/work/[id]' : '/financial/[id]', params: { id: row.id } })}
    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, minHeight: 56 }}>
    <View style={{ flex: 1 }}>
      <ThemedText variant="bodyStrong" numberOfLines={1}>{row.counterparty || row.description}</ThemedText>
      <ThemedText variant="small" numberOfLines={1}>{row.counterparty ? row.description : row.occupation || row.kind.toLowerCase()}</ThemedText>
    </View>
    <View style={{ alignItems: 'flex-end' }}>
      <ThemedText variant="bodyStrong">{formatMoney(value)}</ThemedText>
      {work && (row.pending_paise ?? 0) > 0 ? <ThemedText variant="small">{formatMoney(row.pending_paise ?? 0)} due</ThemedText> : null}
    </View>
  </Pressable>;
}

export function FinancialHome() {
  const token = useSession((state) => state.session)?.token;
  return <WorkerFinancialHome key={token ?? 'signed-out'} />;
}

function WorkerFinancialHome() {
  const profile = useProfile();
  const session = useSession((state) => state.session);
  const token = session?.token;
  const colors = useColors();
  const { t } = useI18n();
  const { rows, error, busy, reload } = useFinancialHistory();
  const [actions, setActions] = useState<InboxAction[]>([]);
  useFocusEffect(useCallback(() => {
    if (!token) { setActions([]); return; }
    let active = true;
    void getStage2Inbox(token).then((items) => {
      if (active && useSession.getState().session?.token === token) setActions(visibleInboxActions(items));
    }).catch(() => { if (active) setActions([]); });
    return () => { active = false; };
  }, [token]));
  const totals = summarizeFinancialRows(rows ?? []);
  const persona = __DEV__ ? demoPersonaForPhone(session?.phone) : undefined;
  const demo = Boolean(persona);
  const occupationNames = profile.occupations.map((occupation) => t(occupation)).join(' · ');
  return <Screen title={profile.name ? `Hello, ${profile.name}` : 'Your money'}
    subtitle={occupationNames || undefined}
    picture={<Character pose="face" height={44} width={44} />}
    action={<Pressable accessibilityRole="button" accessibilityLabel="Open Profile" onPress={() => router.push('/profile')}
      style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandSoft }}>
      {persona ? <DemoPersonaPortrait persona={persona} size={44} />
        : <ThemedText variant="bodyStrong">{(profile.name || 'Me').trim().slice(0, 2).toUpperCase()}</ThemedText>}
    </Pressable>}>
    {demo ? <ThemedText variant="small">Demo workspace · synthetic records</ThemedText> : null}
    {error ? <Card tone="yellow"><ThemedText accessibilityRole="alert">Could not refresh saved records. Amounts may be out of date.</ThemedText><Button title="Try again" onPress={() => void reload()} /></Card> : null}
    {rows === null ? <ThemedText>Loading saved financial activity…</ThemedText> : <>
      <Card tone="lime">
        <ThemedText variant="small">Money reported received · all recorded dates</ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={`View received payments, ${formatMoney(totals.receivedPaise)}`}
          onPress={() => router.push('/history?filter=work')}><ThemedText variant="figure">{formatMoney(totals.receivedPaise)}</ThemedText></Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm }}>
          <Metric label="Work value" value={formatMoney(totals.workPaise)} destination="/history?filter=work" />
          <Metric label="Still due" value={formatMoney(totals.pendingPaise)} destination="/history?filter=pending" />
          <Metric label="Expenses" value={formatMoney(totals.expensesPaise)} destination="/history?filter=expenses" />
          {totals.deductionsPaise > 0 ? <Metric label="Deductions" value={formatMoney(totals.deductionsPaise)} destination="/history?filter=work" /> : null}
        </View>
      </Card>
      <Button title="Tell me about your work" onPress={() => router.push('/stage1?mode=voice')} />
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <View style={{ flex: 1 }}><Button variant="secondary" title="Add work" onPress={() => router.push('/stage1?mode=manual')} /></View>
        <View style={{ flex: 1 }}><Button variant="secondary" title="Collect" onPress={() => router.push('/history?filter=pending')} /></View>
        <View style={{ flex: 1 }}><Button variant="secondary" title="Receipt" onPress={() => router.push('/history?filter=work')} /></View>
      </View>
      <WhatsAppDraftsSection />
      {actions.length > 0 ? <Card tone="yellow"><ThemedText variant="heading">Needs attention</ThemedText>
        <Button variant="quiet" title={actions[0].explanation} onPress={() => actions[0].work_event_id
          ? router.push({ pathname: '/work/[id]', params: { id: actions[0].work_event_id } }) : router.push('/inbox')} />
      </Card> : null}
      <View style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <ThemedText variant="heading">Recent activity</ThemedText>
          <Button variant="quiet" title="View all" onPress={() => router.push('/history')} />
        </View>
        {rows.length === 0 ? <ThemedText>Your first saved work or payment will appear here.</ThemedText> :
          rows.slice(0, 3).map((row) => <ActivityRow key={row.id} row={row} />)}
      </View>
      <Button variant="quiet" title="View my TrustGraph" onPress={() => router.push('/stage2-graph')} />
    </>}
    {busy && rows !== null ? <ThemedText variant="small">Refreshing…</ThemedText> : null}
  </Screen>;
}
