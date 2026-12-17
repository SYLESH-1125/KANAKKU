import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';
import { openKept } from '@/sync/files';

import { Button } from './button';
import { ThemedText } from './themed-text';

/** A receipt or bill kept on the phone. A picture is shown; a PDF opens in another app. */
export function KeptFile({ title, fileName }: { title: MessageKey; fileName: string }) {
  const styles = useStyles();
  const { t } = useI18n();
  const [uri, setUri] = useState<string | null>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    openKept(fileName).then(setUri, () => setUri(null));
  }, [fileName]);

  async function open() {
    if (!uri) return;
    try {
      if (Platform.OS === 'web') window.open(uri);
      else await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    } catch {
      setFailed(true);
    }
  }

  if (uri === undefined) return null;
  return (
    <View style={styles.group}>
      <ThemedText variant="heading" role="heading">
        {t(title)}
      </ThemedText>
      {uri === null || failed ? (
        <ThemedText>{t('receiptMissing')}</ThemedText>
      ) : fileName.endsWith('.pdf') ? (
        <Button variant="secondary" title={t('seeReceipt')} onPress={open} />
      ) : (
        <Image
          source={{ uri }}
          contentFit="contain"
          alt={t(title)}
          onError={() => setFailed(true)}
          style={styles.picture}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  picture: { height: 480, borderRadius: radius.md, backgroundColor: colors.brandSoft },
}));
