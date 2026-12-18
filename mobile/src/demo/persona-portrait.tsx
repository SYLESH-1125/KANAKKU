import { Image } from 'expo-image';
import { View } from 'react-native';

import { makeStyles } from '@/theme';

import type { DemoPersona } from './personas';

const portraits = {
  man: require('../../assets/character/man/face.webp'),
  woman: require('../../assets/character/woman/face.webp'),
} as const;

/** Portraits are assigned only to known synthetic personas; real workers keep their own visual preferences. */
export function DemoPersonaPortrait({ persona, size = 64 }: { persona: DemoPersona; size?: number }) {
  const styles = useStyles();
  return <View style={[styles.frame, { width: size, height: size, borderRadius: size / 2 }]}>
    <Image
      source={portraits[persona.portrait]}
      contentFit="contain"
      contentPosition="bottom"
      accessible={false}
      aria-hidden
      style={{ width: size - 8, height: size - 8 }}
    />
  </View>;
}

const useStyles = makeStyles((colors) => ({
  frame: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.paper,
    backgroundColor: colors.skyDeep,
    borderCurve: 'continuous',
  },
}));
