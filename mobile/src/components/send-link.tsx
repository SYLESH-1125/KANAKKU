import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { useSession } from '@/account/session';
import { request } from '@/api/client';
import { siteUrl } from '@/api/base-url';
import { useI18n, type MessageKey } from '@/i18n';
import { syncNow } from '@/sync/sync';
import { makeStyles, spacing } from '@/theme';
import { problemText } from '@/utils/problem';

import { Button } from './button';
import { ThemedText } from './themed-text';

/**
 * Lets the worker send one record to its customer by WhatsApp, SMS or anything else on the phone.
 * The worker chooses the person and sends it: KANAKKU never messages a customer itself.
 */
export function SendLink({ id }: { id: string }) {
  const styles = useStyles();
  const { t, language } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const signedIn = useSession(({ session }) => Boolean(session));
  const [link, setLink] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const share = async (url: string) => {
    // A browser without sharing, or a worker who changes their mind. The link is on the screen.
    await Share.share({ message: t('linkMessage').replace('{link}', url) }).catch(() => {});
  };

  async function make() {
    if (!signedIn) return router.push('/login');
    setWorking(true);
    setProblem(null);
    try {
      // The customer must see this record exactly as it is now.
      await syncNow(db);
      const { session } = useSession.getState();
      if (!session) return router.push('/login');
      const { path } = await request<{ path: string }>(`/records/${id}/link`, {
        method: 'POST',
        token: session.token,
        json: { language },
      });
      const url = siteUrl() + path;
      setLink(url);
      share(url);
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <View style={styles.group}>
      <Button
        variant="secondary"
        title={t(link ? 'shareLink' : 'sendLink')}
        loading={working}
        onPress={() => (link ? share(link) : make())}
      />
      {link ? (
        <>
          <ThemedText language="en" selectable style={styles.link}>
            {link}
          </ThemedText>
          <ThemedText variant="small">{t('linkReady')}</ThemedText>
          {__DEV__ ? <ThemedText variant="small">{t('linkTest')}</ThemedText> : null}
        </>
      ) : (
        <ThemedText variant="small">{t('linkHint')}</ThemedText>
      )}
      {problem ? (
        <ThemedText role="alert" style={styles.problem}>
          {t(problem)}
        </ThemedText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.xs },
  link: { color: colors.brand },
  problem: { color: colors.disputed },
}));
