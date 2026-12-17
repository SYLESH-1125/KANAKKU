import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Field } from '@/components/field';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { updateProfile, type Profile } from '@/profile/profile';
import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { indianStates } from './indian-states';

export const isBirthYear = (year: string) =>
  year === '' || (/^\d{4}$/.test(year) && +year >= 1920 && +year <= new Date().getFullYear() - 14);

export const detailsReady = (profile: Profile) =>
  profile.name.trim() !== '' && profile.state !== '' && isBirthYear(profile.birthYear);

/** `tried` is true after Next was pressed with something missing. */
export function Details({ profile, tried }: { profile: Profile; tried: boolean }) {
  const styles = useStyles();
  const { t } = useI18n();
  const [stateText, setStateText] = useState(profile.state);
  const typed = stateText.trim().toLowerCase();
  const matches =
    typed && !profile.state
      ? indianStates.filter((name) => name.toLowerCase().includes(typed)).slice(0, 5)
      : [];

  function chooseState(name: string) {
    setStateText(name);
    updateProfile({ state: name });
  }

  function typeState(text: string) {
    setStateText(text);
    // Only a name from the list is kept, because schemes are matched by state.
    const exact = indianStates.find((name) => name.toLowerCase() === text.trim().toLowerCase());
    updateProfile({ state: exact ?? '' });
  }

  return (
    <>
      <Field
        label={t('yourName')}
        hint={t('yourNameHint')}
        value={profile.name}
        onChangeText={(name) => updateProfile({ name })}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={60}
        error={tried && !profile.name.trim() ? t('nameError') : null}
      />
      <View style={styles.group}>
        <Field
          label={t('state')}
          hint={t('stateHint')}
          value={stateText}
          onChangeText={typeState}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={60}
          error={tried && !profile.state ? t('stateError') : null}
        />
        {matches.map((name) => (
          <Pressable
            key={name}
            role="button"
            aria-label={name}
            onPress={() => chooseState(name)}
            style={({ pressed }) => [styles.match, pressed && styles.pressed]}>
            <ThemedText language="en" style={styles.matchText}>
              {name}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <Field
        label={t('district')}
        value={profile.district}
        onChangeText={(district) => updateProfile({ district })}
        autoCapitalize="words"
        maxLength={60}
      />
      <Field
        label={t('place')}
        value={profile.place}
        onChangeText={(place) => updateProfile({ place })}
        autoCapitalize="words"
        maxLength={60}
      />
      <Field
        label={t('birthYear')}
        value={profile.birthYear}
        onChangeText={(birthYear) => updateProfile({ birthYear: birthYear.replace(/\D/g, '') })}
        keyboardType="number-pad"
        maxLength={4}
        error={tried && !isBirthYear(profile.birthYear) ? t('birthYearError') : null}
      />
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  match: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.brandSoft,
  },
  pressed: { opacity: 0.7 },
  matchText: { color: colors.brand },
}));
