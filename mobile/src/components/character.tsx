import { Image } from 'expo-image';
import { View, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useColors, useLook } from '@/theme';
import { useSession } from '@/account/session';
import { demoPersonaForPhone } from '@/demo/personas';

// Drawn by design/character/render.py, which holds the model and every pose.
const poses = {
  hello: {
    man: require('../../assets/character/man/hello.webp'),
    woman: require('../../assets/character/woman/hello.webp'),
  },
  point: {
    man: require('../../assets/character/man/point.webp'),
    woman: require('../../assets/character/woman/point.webp'),
  },
  peek: {
    man: require('../../assets/character/man/peek.webp'),
    woman: require('../../assets/character/woman/peek.webp'),
  },
  work: {
    man: require('../../assets/character/man/work.webp'),
    woman: require('../../assets/character/woman/work.webp'),
  },
  cheer: {
    man: require('../../assets/character/man/cheer.webp'),
    woman: require('../../assets/character/woman/cheer.webp'),
  },
  think: {
    man: require('../../assets/character/man/think.webp'),
    woman: require('../../assets/character/woman/think.webp'),
  },
  face: {
    man: require('../../assets/character/man/face.webp'),
    woman: require('../../assets/character/woman/face.webp'),
  },
} as const;

type Props = { pose: keyof typeof poses; height: number; width: number; style?: StyleProp<ImageStyle> };

/** KANAKKU's helper. Only ever decoration: the words beside it say everything. */
export function Character({ pose, height, width, style }: Props) {
  const officer = useLook((look) => look.officer);
  const phone = useSession((state) => state.session?.phone);
  const persona = __DEV__ ? demoPersonaForPhone(phone) : undefined;
  return (
    <Image
      source={poses[pose][persona?.portrait ?? officer]}
      contentFit="contain"
      contentPosition="bottom"
      loading="eager"
      accessible={false}
      aria-hidden
      style={[{ height, width }, style]}
    />
  );
}

/** Three short strokes beside the helper's head, pointing something out. */
export function Sparks({ size = 40, flip, style }: { size?: number; flip?: boolean; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={[{ width: size, height: size }, flip && { transform: [{ scaleX: -1 }] }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 40 40">
        <Path d="M24 5l5 12M10 14l11 9M5 31l13 1" stroke={colors.yellowDeep} strokeWidth={5} strokeLinecap="round" />
      </Svg>
    </View>
  );
}
