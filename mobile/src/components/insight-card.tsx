import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';

import { Card } from './card';
import { Character } from './character';
import { Icon } from './icon';
import { ThemedText } from './themed-text';

/** The helper at his laptop, explaining what the numbers mean. */
export function InsightCard({ title, lines }: { title?: string; lines: string[] }) {
  return (
    <Card tone="yellow" style={styles.card}>
      <View>
        <View style={styles.bulb}>
          <Icon name="bulb" size={30} />
        </View>
        <Character pose="work" height={146} width={112} />
      </View>
      <View style={styles.words}>
        {title ? (
          <ThemedText variant="heading" role="heading">
            {title}
          </ThemedText>
        ) : null}
        {lines.map((line) => (
          <ThemedText key={line}>{line}</ThemedText>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, paddingBottom: 0 },
  bulb: { alignSelf: 'flex-end', marginBottom: -spacing.sm },
  words: { flex: 1, gap: spacing.sm, alignSelf: 'center', paddingBottom: spacing.md },
});
