import { Pressable, View } from 'react-native';

import { languages, useI18n } from '@/i18n';
import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { ThemedText } from './themed-text';

export function LanguagePicker() {
  const styles = useStyles();
  const { language, setLanguage, t } = useI18n();
  return (
    <View role="radiogroup" aria-label={t('language')} style={styles.list}>
      {languages.map(({ code, name }) => {
        const chosen = code === language;
        return (
          <Pressable
            key={code}
            role="radio"
            aria-label={name}
            aria-checked={chosen}
            onPress={() => setLanguage(code)}
            style={({ pressed }) => [styles.row, (pressed || chosen) && styles.highlight]}>
            <View style={[styles.ring, chosen && styles.ringChosen]}>
              {chosen ? <View style={styles.dot} /> : null}
            </View>
            <ThemedText variant={chosen ? 'bodyStrong' : 'body'} language={code}>
              {name}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { gap: spacing.xs },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
  },
  highlight: { backgroundColor: colors.brandSoft },
  ring: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.inkSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringChosen: { borderColor: colors.brand },
  dot: { width: 10, height: 10, borderRadius: radius.full, backgroundColor: colors.brand },
}));
