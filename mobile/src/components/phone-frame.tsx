import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { makeStyles } from '@/theme';

/** Keeps the browser preview as narrow as a phone. On a phone it does nothing. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const styles = useStyles();
  if (Platform.OS !== 'web') return children;
  return (
    <View style={styles.desk}>
      <View style={styles.phone}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  desk: { flex: 1, alignItems: 'center', backgroundColor: colors.desk },
  phone: { flex: 1, width: '100%', maxWidth: 460, overflow: 'hidden' },
}));
