import { useHeaderHeight } from 'expo-router/react-navigation';
import { useRef, type ReactNode, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, spacing } from '@/theme';

import { Sky } from './sky';
import { ThemedText } from './themed-text';

type ScreenProps = {
  title: string;
  subtitle?: string;
  /** Sits before the title. */
  picture?: ReactNode;
  /** Sits in the top corner, beside the title. */
  action?: ReactNode;
  scroller?: Ref<ScrollViewInstance>;
  children: ReactNode;
};

/** The body of a main tab: its title, then its content. */
export function Screen({ title, subtitle, picture, action, scroller, children }: ScreenProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      ref={scroller}
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.sky}>
        <Sky />
      </View>
      <View style={styles.top}>
        {picture}
        <View style={styles.words}>
          <ThemedText variant="title" role="heading">
            {title}
          </ThemedText>
          {subtitle ? <ThemedText variant="small">{subtitle}</ThemedText> : null}
        </View>
        {action}
      </View>
      {children}
    </ScrollView>
  );
}

type StackScreenProps = {
  children: ReactNode;
  /** Stays at the bottom, above the keyboard. */
  footer?: ReactNode;
  /** Scrolls down as new things are added at the end, as in a conversation. */
  followEnd?: boolean;
};

/** The body of a screen opened on top of the tabs. Its title is in the header bar. */
export function StackScreen({ children, footer, followEnd = false }: StackScreenProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollViewInstance>(null);
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.fill}>
      <ScrollView
        ref={scroller}
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (followEnd) scroller.current?.scrollToEnd({ animated: true });
        }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: spacing.md, paddingBottom: (footer ? 0 : insets.bottom) + spacing.lg },
        ]}>
        <View style={styles.sky}>
          <Sky />
        </View>
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  // Scrolls away with the page, so the records below sit on a plain background.
  sky: { position: 'absolute', top: 0, left: 0, right: 0, height: 420 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
  fill: { flex: 1, backgroundColor: colors.background },
  footer: {
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.background,
  },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl, gap: spacing.lg },
}));
