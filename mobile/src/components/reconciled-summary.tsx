import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { getReconciledFinancialProfile, type ReconciledFinancialProfile } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { formatMoney } from '@/utils/money';

export function ReconciledSummary() {
  const token = useSession((state) => state.session)?.token;
  const [profile, setProfile] = useState<ReconciledFinancialProfile | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    setProfile(null);
    setFailed(false);
    if (!token) return;
    let active = true;
    void getReconciledFinancialProfile(token).then((result) => {
      if (active) setProfile(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [token]));

  return (
    <Card tone="lime">
      <View style={{ gap: 8 }}>
        <ThemedText variant="bodyStrong" role="heading">How your income is supported</ThemedText>
        <ThemedText variant="small">Worker-only summary from saved work assessments. Reported claims are not certified income.</ThemedText>
        {!token ? <ThemedText>Sign in to load your reconciled summary.</ThemedText> : null}
        {token && !profile && !failed ? <ThemedText>Loading saved assessments…</ThemedText> : null}
        {failed ? <ThemedText accessibilityRole="alert">Snapshot unavailable. Existing records are unchanged.</ThemedText> : null}
        {profile && profile.work_event_count === 0 ? <ThemedText>No assessed work records yet.</ThemedText> : null}
        {profile && profile.work_event_count > 0 ? (
          <>
            <ThemedText>Work value: {profile.work_value_paise === null ? `${formatMoney(profile.work_value_known_paise)} known; ${profile.work_value_unknown_count} incomplete` : formatMoney(profile.work_value_paise)}</ThemedText>
            <ThemedText>Reported received: {formatMoney(profile.reported_received_paise)}</ThemedText>
            <ThemedText>Unique received claims: {formatMoney(profile.unique_received_claims_paise)} · {profile.unique_received_claim_count} payment claims</ThemedText>
            {profile.platform_gross_earnings_paise > 0 ? <ThemedText>Platform gross: {formatMoney(profile.platform_gross_earnings_paise)} · deductions: {formatMoney(profile.platform_deductions_paise)} · net payout: {formatMoney(profile.platform_net_settlement_paise)}</ThemedText> : null}
            <ThemedText>Matched reported movements: {formatMoney(profile.established_canonical_receipts_paise)} · {profile.established_canonical_payment_count} identities. Matching does not verify the source.</ThemedText>
            <ThemedText>Unresolved reported receipts: {formatMoney(profile.unresolved_reported_claims_paise)} · {profile.unresolved_payment_identity_count} identities</ThemedText>
            <ThemedText>Outstanding: {profile.outstanding_paise === null ? `${formatMoney(profile.outstanding_known_paise)} known; ${profile.outstanding_unknown_count} unknown` : formatMoney(profile.outstanding_paise)}</ThemedText>
            <ThemedText>Evidence-limited support: {formatMoney(profile.limited_support_paise)} · Declaration only: {formatMoney(profile.declared_only_paise)}</ThemedText>
            <ThemedText>Expenses, all time: {formatMoney(profile.expenses_all_time_paise)}</ThemedText>
            <ThemedText>Open findings: {profile.findings.length} · {profile.work_event_count} assessed work records</ThemedText>
            {profile.household_assessment ? <ThemedText>Household screen: {profile.household_assessment.annual_income_status ?? 'unknown'} · repayments {profile.household_assessment.repayment_policy_result ?? 'unknown'} · worker-declared inputs only</ThemedText> : null}
          </>
        ) : null}
      </View>
    </Card>
  );
}
