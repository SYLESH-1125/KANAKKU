import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import { palettes, type Colors } from './colors';
import { useLook } from './look';

type Named<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };

/** The colours of the look chosen on this phone. */
export function useColors(): Colors {
  return palettes[useLook(({ color }) => color)];
}

/** Styles that use the app's colours. Gives a hook, so a screen repaints when the look changes. */
export function makeStyles<T extends Named<T>>(build: (colors: Colors) => T & Named<unknown>) {
  const made = {
    blue: StyleSheet.create(build(palettes.blue)),
    pink: StyleSheet.create(build(palettes.pink)),
  };
  return function useStyles(): T {
    return made[useLook(({ color }) => color)] as T;
  };
}
