/**
 * Two colour sets, blue and pink. Both are matte: flat tones, as on painted card, with no gloss
 * and no pure white. Words keep a contrast of at least 4.5 to 1 on every tone they are put on.
 */

// The same in both, because they carry a meaning.
const shared = {
  onBrand: '#FFFFFF',
  // Money doing well, and a helping hand.
  lime: '#DFEBB4',
  yellow: '#F6E3A1',
  yellowDeep: '#E9B93A',
  green: '#86BE93',
  greenSoft: '#CFE6D3',
  onGreenSoft: '#0B5230',
  red: '#E79288',
  redSoft: '#F6D3CE',
  earned: '#AECB4B',
  earnedEdge: '#5F7A12',

  // Evidence threads. Always paired with a stitch shape and a label, never colour alone.
  declared: '#8A5200',
  customer: '#1B50BE',
  digital: '#0B6B39',
  field: '#6336C4',
  disputed: '#B3261F',
} as const;

const blue = {
  ...shared,
  background: '#F3F6FA',
  /** Cards. */
  surface: '#DDE7F4',
  /** What can be typed in or chosen. */
  paper: '#FAFCFF',
  ink: '#16223A',
  inkSoft: '#46536D',
  unclear: '#525E77',
  line: '#C2D0E4',
  /** Edges that must be seen: boxes to type in, dots still to fill. */
  edge: '#7F92B3',
  brand: '#1D55C4',
  brandSoft: '#C9DAF2',
  sky: '#B4CDEE',
  skyDeep: '#7FAAE6',
  desk: '#CBD8EA',
};

export type Colors = Record<keyof typeof blue, string>;

const pink: Colors = {
  ...shared,
  background: '#FCF4F7',
  surface: '#F6DDE7',
  paper: '#FFFAFC',
  ink: '#30162A',
  inkSoft: '#69475B',
  unclear: '#6C4F64',
  line: '#E5BFCF',
  edge: '#B0809A',
  brand: '#A82161',
  brandSoft: '#F3CBDB',
  sky: '#F2BDD1',
  skyDeep: '#E08DB0',
  desk: '#EBCFDB',
};

export const palettes = { blue, pink } as const;
