import { useRouter } from 'expo-router';

import { ActionCard } from '@/components/action-card';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';

import { ConnectionCheck } from './connection-check';

/** Every way of bringing records in. A way that does not work yet is not listed. */
export function Channels() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <StackScreen>
      <ThemedText>{t('channelsIntro')}</ThemedText>
      <ActionCard
        icon="receipt"
        title={t('channelReceipt')}
        hint={t('addReceiptHint')}
        onPress={() => router.push('/add/receipt')}
      />
      <ActionCard
        icon="message"
        title={t('messageTitle')}
        hint={t('messageHint')}
        onPress={() => router.push('/add/message')}
      />
      <ActionCard
        icon="message"
        title={t('whatsappTitle')}
        hint={t('whatsappChannelHint')}
        onPress={() => router.push('/whatsapp')}
      />
      <ActionCard
        icon="cash"
        title={t('writeCash')}
        hint={t('writeCashHint')}
        onPress={() => router.push({ pathname: '/add/cash', params: { direction: 'IN' } })}
      />
      <Card>
        <ThemedText variant="heading" role="heading">
          {t('connection')}
        </ThemedText>
        <ConnectionCheck />
      </Card>
    </StackScreen>
  );
}
