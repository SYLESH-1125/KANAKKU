import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { deleteAccount, logOut } from '@/account/leave';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Detail } from '@/components/detail';
import { Icon } from '@/components/icon';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n, type MessageKey } from '@/i18n';
import { syncNow, useSyncStatus } from '@/sync/sync';
import { makeStyles, spacing } from '@/theme';
import { problemText } from '@/utils/problem';

/** Whether the worker's records are safe elsewhere, and how to leave or erase the account. */
export function AccountScreen() {
  const styles = useStyles();
  const { t, formatTime } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const session = useSession((state) => state.session);
  const { state, lastSyncedAt, waiting } = useSyncStatus();
  // Profile's Log out button opens this screen already asking.
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const [asking, setAsking] = useState<'logOut' | 'delete' | null>(ask === 'logOut' ? 'logOut' : null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  if (!session) {
    return (
      <StackScreen>
        <Card style={styles.intro}>
          <Icon name="cloud" size={64} />
          <ThemedText variant="bodyStrong" style={styles.centred}>
            {t('signedOut')}
          </ThemedText>
          <ThemedText style={styles.centred}>{t('loginWhy')}</ThemedText>
        </Card>
        <Button title={t('createOrLogin')} onPress={() => router.push('/login')} />
      </StackScreen>
    );
  }

  async function run(task: () => Promise<MessageKey | null>) {
    setWorking(true);
    setProblem(null);
    try {
      setProblem(await task());
      setAsking(null);
    } catch (error) {
      setProblem(problemText(error));
    }
    setWorking(false);
  }

  const status: MessageKey | null =
    state === 'offline'
      ? 'needsInternet'
      : state === 'failed'
        ? 'syncFailed'
        : state === 'syncing'
          ? 'syncing'
          : waiting === 0
            ? 'backedUp'
            : null;

  return (
    <StackScreen>
      <Card>
        <Detail label={t('mobileNumber')} value={session.phone} language="en" />
        {lastSyncedAt ? <Detail label={t('lastBackup')} value={formatTime(lastSyncedAt)} /> : null}
      </Card>
      <View style={styles.group}>
        {status ? <ThemedText aria-live="polite">{t(status)}</ThemedText> : null}
        {waiting > 0 ? (
          <ThemedText>{t('waiting').replace('{n}', String(waiting))}</ThemedText>
        ) : null}
        <Button
          variant="secondary"
          title={t('backupNow')}
          loading={state === 'syncing' && !working}
          onPress={() => syncNow(db)}
        />
      </View>

      {problem ? (
        <ThemedText role="alert" style={styles.problem}>
          {t(problem)}
        </ThemedText>
      ) : null}

      {asking === null ? (
        <View style={styles.group}>
          <Button variant="quiet" title={t('logOut')} onPress={() => setAsking('logOut')} />
          <Button variant="danger" title={t('deleteAccount')} onPress={() => setAsking('delete')} />
        </View>
      ) : (
        <View style={styles.group}>
          <ThemedText variant="heading" role="heading">
            {t(asking === 'logOut' ? 'logOut' : 'deleteAccount')}
          </ThemedText>
          <ThemedText>{t(asking === 'logOut' ? 'logOutAsk' : 'deleteAccountAsk')}</ThemedText>
          {asking === 'logOut' ? (
            <Button
              title={t('logOut')}
              loading={working}
              onPress={() => run(async () => ((await logOut(db)) ? null : 'logOutBlocked'))}
            />
          ) : (
            <Button
              variant="danger"
              title={t('deleteForever')}
              loading={working}
              onPress={() =>
                run(async () => {
                  await deleteAccount(db);
                  return null;
                })
              }
            />
          )}
          <Button
            variant="secondary"
            title={t('cancel')}
            disabled={working}
            onPress={() => setAsking(null)}
          />
        </View>
      )}
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  intro: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
  centred: { textAlign: 'center' },
  group: { gap: spacing.sm },
  problem: { color: colors.disputed },
}));
