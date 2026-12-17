import { useEffect } from 'react';
import { Platform, View } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

import { Button } from './button';
import { ThemedText } from './themed-text';

/** Shown when the record book cannot be opened. The records are still on the phone. */
export function StorageProblem({ retry }: { retry: () => Promise<void> }) {
  const styles = useStyles();
  const { t } = useI18n();

  // In the browser preview a page that was just refreshed can still hold the record file for a
  // moment. A phone has only one copy of the app open, so this never happens there.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const timer = setTimeout(retry, 1500);
    return () => clearTimeout(timer);
  }, [retry]);

  return (
    <View style={styles.page}>
      <ThemedText>{t('storageFailed')}</ThemedText>
      <Button title={t('tryAgain')} onPress={retry} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  page: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
}));
