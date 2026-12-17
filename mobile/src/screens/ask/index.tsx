import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Character, Sparks } from '@/components/character';
import { RoundButton } from '@/components/round-button';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { loadFacts } from '@/money-facts/load';
import { findQuestion, questions, type Question } from '@/money-facts/questions';
import { makeStyles, radius, spacing, textStyle, touchTarget, useColors } from '@/theme';

import { Answer } from './answer';

type Turn = { words: string; question: Question | null };

/**
 * Questions about the worker's own money. The answers are sums over the records on this phone.
 * Nothing is sent anywhere, and nothing is guessed: an unknown question is said to be unknown.
 */
export function AskScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { t, language } = useI18n();
  const { value: facts } = useLoaded(loadFacts);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typed, setTyped] = useState('');
  if (!facts) return null;

  const ask = (turn: Turn) => {
    setTurns((before) => [...before, turn]);
    setTyped('');
  };
  const send = () => {
    const words = typed.trim();
    if (words) ask({ words, question: findQuestion(words) });
  };

  return (
    <StackScreen
      followEnd={turns.length > 0}
      footer={
        <View style={styles.footer}>
          <TextInput
            aria-label={t('askPlaceholder')}
            placeholder={t('askPlaceholder')}
            placeholderTextColor={colors.unclear}
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={send}
            submitBehavior="submit"
            returnKeyType="send"
            maxLength={120}
            style={[textStyle('body', language, colors), styles.input]}
          />
          <RoundButton
            main
            mark="send"
            label={t('askSend')}
            disabled={!typed.trim()}
            onPress={send}
          />
        </View>
      }>
      {turns.length === 0 ? (
        <View style={styles.welcome}>
          <Sparks style={styles.sparks} />
          <Character pose="think" width={180} height={210} />
        </View>
      ) : null}
      {turns.map(({ words, question }, n) => (
        // Turns are only ever added at the end.
        <View key={n} style={styles.turn}>
          <View style={styles.mine}>
            <ThemedText>{words}</ThemedText>
          </View>
          <View style={styles.reply}>
            <View style={styles.face}>
              <Character pose="face" width={38} height={38} />
            </View>
            <View aria-live="polite" style={styles.bubble}>
              {question ? (
                <Answer question={question} facts={facts} />
              ) : (
                <ThemedText>{t('askUnknown')}</ThemedText>
              )}
            </View>
          </View>
        </View>
      ))}
      <View style={styles.questions}>
        {questions.map((question) => (
          <Pressable
            key={question}
            role="button"
            aria-label={t(`q_${question}`)}
            onPress={() => ask({ words: t(`q_${question}`), question })}
            style={({ pressed }) => [styles.question, pressed && styles.pressed]}>
            <ThemedText variant="small" style={styles.questionText}>
              {t(`q_${question}`)}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <ThemedText variant="small">{t('askNote')}</ThemedText>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  welcome: { alignItems: 'center', justifyContent: 'center' },
  sparks: { position: 'absolute', top: 0, left: '16%' },
  turn: { gap: spacing.md },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderBottomRightRadius: 6,
    backgroundColor: colors.brandSoft,
  },
  reply: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  face: {
    width: 44,
    height: 44,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.paper,
    backgroundColor: colors.skyDeep,
  },
  bubble: {
    flex: 1,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderTopLeftRadius: 6,
    backgroundColor: colors.paper,
  },
  questions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  question: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.edge,
    backgroundColor: colors.paper,
  },
  questionText: { color: colors.brand },
  pressed: { opacity: 0.75 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.edge,
    backgroundColor: colors.paper,
  },
}));
