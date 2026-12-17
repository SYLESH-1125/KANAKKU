import { View } from 'react-native';

import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';

import { Character, Sparks } from './character';
import { Grain } from './grain';
import { Icon } from './icon';
import { ThemedText } from './themed-text';
import { Tile } from './tile';

export const uploadWays = ['camera', 'gallery', 'files'] as const;
export type UploadWay = (typeof uploadWays)[number];

const ways = {
  camera: { icon: 'camera', label: 'takePhoto' },
  gallery: { icon: 'gallery', label: 'chooseScreenshot' },
  files: { icon: 'folder', label: 'choosePdf' },
} as const;

type Props = {
  /** A problem with the last file takes the place of the hint. */
  problem?: MessageKey;
  onChoose: (way: UploadWay) => void;
};

/** The helper looking over a card that takes a receipt from the camera, the gallery or a file. */
export function UploadBox({ problem, onChoose }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View>
      <View style={styles.top}>
        <Sparks size={38} style={styles.sparks} />
        <Character pose="peek" height={206} width={216} />
        <Sparks size={38} flip style={styles.sparks} />
      </View>
      <View style={styles.card}>
        <Grain corner={radius.lg} />
        <View style={styles.dashes}>
          <Icon name="scan" size={58} />
          <ThemedText variant="heading" role="heading" style={styles.centred}>
            {t('scanTitle')}
          </ThemedText>
          {problem ? (
            <ThemedText role="alert" style={[styles.centred, styles.problem]}>
              {t(problem)}
            </ThemedText>
          ) : (
            <ThemedText variant="small" style={styles.centred}>
              {t('addReceiptHint')}
            </ThemedText>
          )}
          <View style={styles.ways}>
            {uploadWays.map((way) => (
              <Tile
                key={way}
                icon={ways[way].icon}
                title={t(way)}
                label={t(ways[way].label)}
                onPress={() => onChoose(way)}
              />
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Looks over the card with his fingers on its edge, so the picture overlaps it.
  top: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: -14,
    zIndex: 1,
    pointerEvents: 'none',
  },
  sparks: { marginTop: spacing.xl, marginHorizontal: -spacing.sm },
  card: {
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  dashes: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.edge,
  },
  centred: { textAlign: 'center' },
  problem: { color: colors.disputed },
  ways: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
}));
