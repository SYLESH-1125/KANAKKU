import { router } from 'expo-router';
import { useState } from 'react';

import { useSession } from '@/account/session';
import { illustrateLoan, illustrateSavings, type LoanIllustration, type SavingsIllustration } from '@/api/stage4';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Choices } from '@/components/choices';
import { Detail } from '@/components/detail';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';

const money = (p: number | null | undefined) => p == null ? 'Not enough information' : `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const paise = (value: string) => Math.round(Number(value) * 100);
export function FinancialPlanningScreen() {
  const token = useSession(s => s.session?.token);
  const [kind, setKind] = useState<'loan' | 'savings'>('loan');
  const [goal, setGoal] = useState('');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [months, setMonths] = useState('12');
  const [obligations, setObligations] = useState('');
  const [saved, setSaved] = useState('0');
  const [loan, setLoan] = useState<LoanIllustration | null>(null);
  const [savings, setSavings] = useState<SavingsIllustration | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const amountNumber = paise(amount);
  const monthsNumber = Number(months);
  const valid = Number.isSafeInteger(amountNumber) && amountNumber > 0 && Number.isInteger(monthsNumber) && monthsNumber > 0 && monthsNumber <= (kind === 'loan' ? 360 : 600) && (kind === 'savings' || (rate !== '' && Number(rate) >= 0 && Number(rate) <= 100));
  const calculate = async () => {
    if (!valid || !token) return;
    setBusy(true); setError('');
    try {
      if (kind === 'loan') { setLoan(await illustrateLoan(token, { amount_paise: amountNumber, annual_rate_percent: Number(rate), months: monthsNumber, existing_monthly_obligations_paise: obligations === '' ? null : paise(obligations) })); }
      else { setSavings(await illustrateSavings(token, { target_paise: amountNumber, months: monthsNumber, already_saved_paise: paise(saved) })); }
    } catch { setError('Could not calculate. Check your entries and try again.'); }
    finally { setBusy(false); }
  };
  return <StackScreen>
    <Choices label="Plan type" value={kind} onChange={v => { setKind(v); setLoan(null); setSavings(null); }} options={[{ value: 'loan', label: 'Loan preparation' }, { value: 'savings', label: 'Savings goal' }]} />
    <ThemedText>{kind === 'loan' ? 'Explore a productive need such as equipment, inventory or a vehicle repair. This does not authorize a loan.' : 'Set a target and see a simple monthly contribution. No return is assumed.'}</ThemedText>
    <Field label="What are you planning for?" value={goal} onChangeText={setGoal} placeholder={kind === 'loan' ? 'Sewing machine, vehicle repair…' : 'Emergency reserve, equipment…'} />
    <Field label={kind === 'loan' ? 'Required amount (₹)' : 'Savings target (₹)'} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
    <Field label="Number of months" keyboardType="number-pad" value={months} onChangeText={setMonths} />
    {kind === 'loan' ? <><Field label="Illustrative annual interest rate (%)" keyboardType="decimal-pad" value={rate} onChangeText={setRate} hint="Use a rate you choose. This is not a live offer." /><Field label="Known existing monthly repayments (₹)" keyboardType="decimal-pad" value={obligations} onChangeText={setObligations} hint="Leave blank if unknown; the residual cash flow then remains unavailable." /></> : <Field label="Already saved (₹)" keyboardType="decimal-pad" value={saved} onChangeText={setSaved} />}
    <Button title="Calculate illustration" disabled={!valid || busy} onPress={calculate} />
    {error ? <ThemedText role="alert">{error}</ThemedText> : null}
    {kind === 'loan' && loan ? <Card><ThemedText variant="heading">Repayment illustration</ThemedText>{goal ? <ThemedText>{goal}</ThemedText> : null}
      <Detail label="Monthly repayment" value={money(loan.monthly_repayment_paise)} /><Detail label="Total repayment" value={money(loan.total_repayment_paise)} /><Detail label="Total interest" value={money(loan.total_interest_paise)} />
      <Detail label="Recorded average monthly receipts" value={money(loan.recorded_average_monthly_receipts_paise)} /><Detail label="Illustrative monthly business expenses" value={money(loan.illustrative_monthly_business_expenses_paise)} /><Detail label="Existing monthly repayments" value={money(loan.existing_obligations_paise)} /><Detail label="Illustrative residual cash flow" value={money(loan.illustrative_residual_cash_flow_paise)} />
      <ThemedText variant="small">Based on {loan.recorded_months} recorded months. Repayment ratio and remaining cash flow are different checks.</ThemedText>{loan.missing_information.map((line, i) => <ThemedText key={i} variant="small">Missing: {line}</ThemedText>)}<ThemedText variant="small">{loan.disclaimer}</ThemedText><Button title="Prepare financial passport" onPress={() => router.push('/passport')} /></Card> : null}
    {kind === 'savings' && savings ? <Card><ThemedText variant="heading">Savings illustration</ThemedText><Detail label="Monthly contribution" value={money(savings.monthly_contribution_paise)} /><Detail label="Recorded average monthly receipts" value={money(savings.recorded_average_monthly_receipts_paise)} /><ThemedText>{savings.irregular_income_tip}</ThemedText>{savings.assumptions.map((line, i) => <ThemedText key={i} variant="small">{line}</ThemedText>)}</Card> : null}
  </StackScreen>;
}
