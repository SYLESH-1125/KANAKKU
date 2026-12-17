import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ActionCard } from '@/components/action-card';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { UploadBox } from '@/components/upload-box';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';

/** Every way of adding something, in one place. Home only leads to the first. */
export function Add() {
  const { t } = useI18n();
  const router = useRouter();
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
