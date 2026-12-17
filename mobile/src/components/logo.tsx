import Svg, { Path } from 'react-native-svg';

import { useColors } from '@/theme';

/** The logo takes the app's own colours, so it is blue in the blue look and pink in the pink one. */
export function useLogoColors() {
  const { brand, yellowDeep } = useColors();
  return { main: brand, gold: yellowDeep };
}

/**
 * KANAKKU's mark: a K whose stem holds three bars of money growing, with a gold rise across it.
 * It also stands for the first letter of the name.
 */
export function Logo({ size = 60 }: { size?: number }) {
  const { main: navy, gold } = useLogoColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      {/* The stem, with three rising bars cut out of its foot. */}
      <Path
        fillRule="evenodd"
        fill={navy}
        d="M12 0H36V100H0V12A12 12 0 0 1 12 0Z M5 74a3 3 0 0 1 6 0V96H5Z M15 66a3 3 0 0 1 6 0V96H15Z M25 58a3 3 0 0 1 6 0V96H25Z"
      />
      <Path fill={navy} d="M36 44L76 0H100L50 56Z" />
      <Path fill={navy} d="M46 58L58 46L100 100H72Z" />
      <Path fill={gold} d="M0 88C26 92 50 80 66 44C60 76 36 100 0 100Z" />
    </Svg>
  );
}
