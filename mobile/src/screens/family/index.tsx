import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { addFamily, removeFamily, useFamily } from '@/profile/family';
import { makeStyles, spacing } from '@/theme';
import { parsePhone } from '@/utils/phone';

/** People whose money is family money, never earnings. */
export function FamilyScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const members = useFamily((state) => state.members);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [tried, setTried] = useState(false);

  const number = phone.trim() ? parsePhone(phone) : '';
  const nameMissing = name.trim().length < 2;

  function add() {
    setTried(true);
    if (nameMissing || number === null) return;
    addFamily(name, number);
    setName('');
    setPhone('');
    setTried(false);
  }

  return (
    <StackScreen>
      <View style={styles.group}>
        <ThemedText>{t('familyIntro')}</ThemedText>
        <ThemedText variant="small">{t('familyPrivacy')}</ThemedText>
      </View>

      {members.length > 0 ? (
        <Card>
          {members.map((one) => (
            <View key={one.id} style={styles.member}>
              <View style={styles.words}>
                <ThemedText variant="bodyStrong">{one.name}</ThemedText>
                {one.phone ? (
                  <ThemedText variant="small" language="en">
                    {one.phone}
                  </ThemedText>
                ) : null}
              </View>
              <Button
                variant="quiet"
                title={t('familyRemove')}
                label={`${t('familyRemove')}: ${one.name}`}
                onPress={() => removeFamily(one.id)}
              />
            </View>
          ))}
        </Card>
      ) : (
        <ThemedText variant="small">{t('familyEmpty')}</ThemedText>
      )}

      <Card>
        <ThemedText variant="heading" role="heading">
          {t('familyAdd')}
        </ThemedText>
        <Field
          label={t('familyName')}
          hint={t('familyNameHint')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          maxLength={60}
          error={tried && nameMissing ? t('familyNameError') : null}
        />
        <Field
          label={t('familyPhone')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={16}
          error={tried && number === null ? t('phoneError') : null}
        />
        <Button title={t('familyAdd')} onPress={add} />
      </Card>
    </StackScreen>
  );
}

const useStyles = makeStyles(() => ({
  group: { gap: spacing.xs },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  words: { flex: 1, minWidth: 0 },
}));
