import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Choices } from '@/components/choices';
import { Detail } from '@/components/detail';
import { Field } from '@/components/field';
import { ManyChoices } from '@/components/many-choices';
import { ReconciledSummary } from '@/components/reconciled-summary';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { loadFacts } from '@/money-facts/load';
import { useProfile } from '@/profile/profile';
import { spacing } from '@/theme';
import { sharePdf } from '@/utils/share-pdf';

import { makeReport, periods, reportHtml, reportParts, type ReportPart } from './report';

/** The worker chooses what goes in, sees exactly that, and only then shares it. */
export function PassportScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const profile = useProfile();
  const { value: facts } = useLoaded(loadFacts);
  const [months, setMonths] = useState<(typeof periods)[number]>('6');
  const [parts, setParts] = useState<ReportPart[]>([...reportParts]);
  const [recipient, setRecipient] = useState('');
  const [state, setState] = useState<'ready' | 'working' | 'failed'>('ready');

  if (!facts) return null;
  const report = makeReport(facts, profile, { parts, months: Number(months), recipient }, i18n);

  async function share() {
    setState('working');
    try {
      await sharePdf(reportHtml(report, i18n), `KANAKKU ${t('passportTitle')}`);
      setState('ready');
    } catch {
      setState('failed');
    }
  }

  return (
    <StackScreen>
      <ThemedText>{t('passportIntro')}</ThemedText>
      <ReconciledSummary />
      <ThemedText variant="small">This on-device passport preview remains based on your selected phone records. The Stage 2 summary above is shown separately and is not included in the shared PDF.</ThemedText>
      <Choices
        label={t('passportPeriod')}
        value={months}
        onChange={setMonths}
        options={periods.map((value) => ({ value, label: t('monthsCount').replace('{n}', value) }))}
      />
      <View style={styles.group}>
        <ThemedText variant="bodyStrong">{t('passportParts')}</ThemedText>
        <ManyChoices
          label={t('passportParts')}
          options={reportParts.map((value) => ({ value, label: t(value) }))}
          value={parts}
          onChange={setParts}
        />
      </View>
      <Field
        label={t('reportFor')}
        hint={t('reportForHint')}
        value={recipient}
        onChangeText={setRecipient}
        maxLength={60}
      />

      <ThemedText variant="heading" role="heading">
        {t('passportPreview')}
      </ThemedText>
      {report.sections.map(({ title, rows }) => (
        <Card key={title}>
          <ThemedText variant="bodyStrong" role="heading">
            {title}
          </ThemedText>
          {rows.map(([label, value]) => (
            <Detail key={label} label={label} value={value} />
          ))}
        </Card>
      ))}
      {report.missing.length > 0 ? (
        <Card tone="yellow">
          <ThemedText variant="bodyStrong">{t('reportMissing')}</ThemedText>
          {report.missing.map((line) => (
            <ThemedText key={line}>{line}</ThemedText>
          ))}
        </Card>
      ) : null}
      <Card>
        <ThemedText variant="bodyStrong" role="heading">
          {t('trustTitle')}
        </ThemedText>
        {report.warnings.length > 0 ? (
          report.warnings.map((line) => <ThemedText key={line}>{line}</ThemedText>)
        ) : (
          <ThemedText>{t('trustNone')}</ThemedText>
        )}
      </Card>

      <View style={styles.group}>
        <ThemedText variant="small">{t('passportConsent')}</ThemedText>
        {state === 'failed' ? <ThemedText role="alert">{t('receiptFailed')}</ThemedText> : null}
        <Button
          title={t('passportShare')}
          loading={state === 'working'}
          disabled={parts.length === 0}
          onPress={share}
        />
      </View>
      <ThemedText variant="small">{t('passportNote')}</ThemedText>
    </StackScreen>
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.sm } });
