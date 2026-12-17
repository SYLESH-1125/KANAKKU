import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';

import { loadDemoData } from './demo-data';

/** Fills the app with made-up records for showing it. Only in the development app. */
export function DemoButton() {
  const { t } = useI18n();
  const db = useSQLiteContext();
  const [state, setState] = useState<'ready' | 'busy' | number>('ready');

  async function fill() {
    setState('busy');
    try {
      setState(await loadDemoData(db));
    } catch {
      setState('ready');
    }
  }

  return (
    <Card>
      <ThemedText variant="bodyStrong">{t('demoTitle')}</ThemedText>
      <ThemedText variant="small">{t('demoHint')}</ThemedText>
      {typeof state === 'number' ? (
        <ThemedText role="alert">
          {state > 0 ? t('demoDone').replace('{n}', String(state)) : t('demoAlready')}
        </ThemedText>
      ) : (
        <Button
          variant="secondary"
          title={t(state === 'busy' ? 'demoBusy' : 'demoFill')}
          disabled={state === 'busy'}
          onPress={fill}
        />
      )}
    </Card>
  );
}
