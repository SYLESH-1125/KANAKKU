import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { checkServer, type ServerState } from '@/api/health';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';

export function ConnectionCheck() {
  const { t } = useI18n();
  const [state, setState] = useState<ServerState | 'checking'>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    checkServer().then((result) => {
      if (current) setState(result);
    });
    return () => {
      current = false;
    };
  }, [attempt]);

  function checkAgain() {
    setState('checking');
    setAttempt((n) => n + 1);
  }

  return (
    <View style={styles.block}>
      <ThemedText aria-live="polite">{t(state)}</ThemedText>
      <Button title={t('tryAgain')} loading={state === 'checking'} onPress={checkAgain} />
    </View>
  );
}

const styles = StyleSheet.create({ block: { gap: spacing.md } });
