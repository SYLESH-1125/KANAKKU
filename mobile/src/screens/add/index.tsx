import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ActionCard } from '@/components/action-card';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { UploadBox } from '@/components/upload-box';
import { useI18n } from '@/i18n';
import { useSession } from '@/account/session';
import { spacing } from '@/theme';

/** Every way of adding something, in one place. Home only leads to the first. */
export function Add() {
  const signedIn = Boolean(useSession((state) => state.session));
  const { t } = useI18n();
  const router = useRouter();
  if (signedIn) return <Screen title="Add financial activity" subtitle="Choose what happened">
    <View style={styles.others}>
      <ActionCard icon="message" title="Speak about work" hint="Record, check the transcript, then review the amounts" onPress={() => router.push('/stage1')} />
      <ActionCard icon="work" title="Add work manually" hint="Work value, individual payments and money due" onPress={() => router.push('/stage1')} />
      <ActionCard icon="wallet" title="Collect money still due" hint="Add a later payment to recorded work" onPress={() => router.push('/history?filter=pending')} />
      <ActionCard icon="moneyOut" title="Record an expense or transfer" hint="Keep money moved separate from work income" onPress={() => router.push('/stage1-other')} />
      <ActionCard icon="receipt" title="Attach a receipt" hint="Open a work record in History and attach supporting evidence" onPress={() => router.push('/history')} />
      <ActionCard icon="file" title="Import previous records" hint="Preview bank or historical CSV rows" onPress={() => router.push('/stage1-import')} />
    </View>
  </Screen>;
  return (
    <Screen title={t('tabAdd')} subtitle={t('addIntro')}>
      <UploadBox
        onChoose={(from) => router.push({ pathname: '/add/receipt', params: { from } })}
      />
      <Button title={t('stage1Title')} onPress={() => router.push('/stage1')} />
      <View style={styles.others}>
        <ActionCard
          icon="message"
          title={t('messageTitle')}
          hint={t('messageHint')}
          onPress={() => router.push('/add/message')}
        />
        <ActionCard
          icon="moneyIn"
          title={t('moneyIn')}
          hint={t('moneyInHint')}
          onPress={() => router.push({ pathname: '/add/cash', params: { direction: 'IN' } })}
        />
        <ActionCard
          icon="moneyOut"
          title={t('moneyOut')}
          hint={t('moneyOutHint')}
          onPress={() => router.push({ pathname: '/add/cash', params: { direction: 'OUT' } })}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ others: { gap: spacing.md } });
