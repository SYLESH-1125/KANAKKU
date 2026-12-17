import { ThemedText } from '@/components/themed-text';
import { useSession } from '@/account/session';
import { useI18n } from '@/i18n';
import { useSyncStatus } from '@/sync/sync';

/** One quiet line for a worker with an account: is everything safe, or is something waiting? */
export function BackupLine() {
  const { t } = useI18n();
  const signedIn = useSession(({ session }) => Boolean(session));
  const { waiting, lastSyncedAt } = useSyncStatus();
  if (!signedIn || (waiting === 0 && !lastSyncedAt)) return null;
  return (
    <ThemedText variant="small">
      {waiting > 0 ? t('waiting').replace('{n}', String(waiting)) : t('backedUp')}
    </ThemedText>
  );
}
