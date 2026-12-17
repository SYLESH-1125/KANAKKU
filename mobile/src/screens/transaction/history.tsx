import { StyleSheet, View } from 'react-native';

import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import type { Acknowledgement, Version } from '@/db/records';
import { useI18n, type MessageKey } from '@/i18n';
import { spacing } from '@/theme';
import { answeredBy } from '@/utils/evidence';

type Event = { key: string; at: string; title: MessageKey; paise?: number; lines: (string | null)[] };
type Props = { versions: Version[]; acknowledgements: Acknowledgement[] };

function versionTitle(version: Version, earlier: Version | undefined): MessageKey {
  if (!earlier) return 'firstSaved';
  if (version.cancelled === earlier.cancelled) return 'changed';
  return version.cancelled ? 'cancelled' : 'restored';
}

/** Everything that ever happened to a record, newest first. Nothing here can be removed. */
export function History({ versions, acknowledgements }: Props) {
  const { t, formatDay, formatTime } = useI18n();

  const events: Event[] = [
    ...versions.map((version, index) => ({
      key: `version ${version.version}`,
      at: version.createdAt,
      title: versionTitle(version, versions[index + 1]),
      paise: version.amountPaise,
      lines: [
        version.description,
        formatDay(version.occurredOn),
        version.reason,
      ],
    })),
    ...acknowledgements.map(
      ({ answeredAt, outcome, method }): Event => ({
        key: `answer ${answeredAt}`,
        at: answeredAt,
        title: outcome === 'AGREED' ? 'customerAgreed' : 'customerDisagreed',
        lines: [t(answeredBy(method))],
      })
    ),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (events.length === 1) return null;
  return (
    <View style={styles.list}>
      <ThemedText variant="heading" role="heading">
        {t('history')}
      </ThemedText>
      {events.map(({ key, at, title, paise, lines }) => (
        <View key={key}>
          <ThemedText variant="bodyStrong">{t(title)}</ThemedText>
          {paise === undefined ? null : <Money variant="body" paise={paise} />}
          <ThemedText variant="small">
            {[formatTime(at), ...lines].filter(Boolean).join('\n')}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
