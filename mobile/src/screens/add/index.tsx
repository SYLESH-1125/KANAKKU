import { useRouter } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionCard } from '@/components/action-card';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { UploadBox } from '@/components/upload-box';
import { useI18n } from '@/i18n';
import { useSession } from '@/account/session';
import { spacing, useColors } from '@/theme';

/** Every way of adding something, in one place. Home only leads to the first. */
export function Add() {
  const signedIn = Boolean(useSession((state) => state.session));
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const dismiss = () => router.canGoBack() ? router.back() : router.replace('/');
  if (signedIn) return <View style={{ flex: 1 }}><Modal visible transparent animationType="slide" onRequestClose={dismiss}>
    <View style={[styles.overlay, { backgroundColor: '#0008' }]}>
      <Pressable accessibilityLabel="Close Add actions" accessibilityRole="button" style={styles.scrim} onPress={dismiss} />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.heading}><ThemedText variant="heading" role="heading">What would you like to record?</ThemedText>
          <Button variant="quiet" title="Close" onPress={dismiss} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.others}>
          <ActionCard icon="message" title="Speak about work" hint="Record, check the words, then review the amounts" onPress={() => router.replace('/stage1?mode=voice')} />
          <ActionCard icon="work" title="Add work manually" hint="Work value, payments and money due" onPress={() => router.replace('/stage1?mode=manual')} />
          <ActionCard icon="wallet" title="Collect money still due" hint="Record a payment against saved work" onPress={() => router.replace('/history?filter=pending')} />
          <ActionCard icon="moneyOut" title="Record an expense" hint="Keep spending separate from earned money" onPress={() => router.replace('/stage1-other')} />
          <ActionCard icon="moneyOut" title="Transfer, deposit or loan" hint="Record money moved without counting it as earnings" onPress={() => router.replace('/stage1-other')} />
          <ActionCard icon="receipt" title="Attach a receipt" hint="Choose saved work, then add its supporting record" onPress={() => router.replace('/history?filter=work')} />
          <ActionCard icon="file" title="Import previous records" hint="Preview CSV rows before saving observations" onPress={() => router.replace('/stage1-import')} />
        </ScrollView>
      </View>
    </View>
  </Modal></View>;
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

const styles = StyleSheet.create({
  others: { gap: spacing.sm, paddingBottom: spacing.md },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1 },
  sheet: { maxHeight: '85%', paddingHorizontal: spacing.md, paddingTop: spacing.md, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
});
