// #125: one palette for light and dark. Screens read these tokens; they do not hardcode colours.

export type ChipTone = { bg: string; fg: string };

export type Colors = {
  ink: string;
  muted: string;
  cream: string;
  card: string;
  line: string;
  accent: string;
  coral: string;
  green: string;
  teal: string;
  danger: string;
  onAccent: string;
  warm: string;
  wash: string;
  photo: string;
  shadow: string;
  // Pastel card backgrounds; ink and muted text sit on them.
  tint: { yellow: string; pink: string; olive: string; blue: string };
  // Calendar dots and bars: a deeper shade of the tint that type's card uses.
  kind: { exam: string; assignment: string; session: string; task: string };
  // The side rail and bottom bar stay dark in both themes.
  side: { bg: string; text: string; muted: string; on: string; onText: string; brand: string };
  // The copilot robot: white shell, dark face, glowing eyes.
  robot: { shell: string; edge: string; screen: string; glow: string };
  // The study streak: flame colours, the text on the flame, and the streak caption.
  flame: { outer: string; inner: string; number: string; text: string };
  chips: ChipTone[];
  // Pastel purple for buttons and the active choice on the lecture page; dark text on it.
  purple: string;
  onPurple: string;
  // Pastel blue, the lecture page's secondary accent: details, borders and the hover wash.
  blue: string;
  blueLine: string;
  blueWash: string;
};

const BLUE = '#b9cde9';

export const light: Colors = {
  ink: '#161616',
  muted: '#524f47',
  cream: '#f5eedb',
  card: '#fffbef',
  line: '#e5dcc4',
  accent: '#4b3a86',
  coral: '#161616',
  green: '#2c6321',
  teal: '#14645d',
  danger: '#a3001c',
  onAccent: '#fffbef',
  warm: '#fdeee6',
  wash: '#f1e9d4',
  photo: '#f0bde4',
  shadow: '0 8px 24px rgba(28, 25, 21, 0.06)',
  tint: { yellow: '#f6d978', pink: '#f0bde4', olive: '#c3d184', blue: '#bfd3ea' },
  kind: { exam: '#a62c82', assignment: '#f2b705', session: '#2b5c99', task: '#566a10' },
  side: { bg: '#141414', text: '#f5eedb', muted: '#b1ac9b', on: '#f5eedb', onText: '#141414', brand: '#f0bde4' },
  purple: '#b99ae8',
  onPurple: '#161616',
  blue: BLUE,
  blueLine: BLUE,
  blueWash: 'rgba(185, 205, 233, 0.45)',
  robot: { shell: '#ffffff', edge: '#c9c4b6', screen: '#141414', glow: '#5fe3e8' },
  flame: { outer: '#ff9600', inner: '#ffc800', number: '#2b1400', text: '#9a4d00' },
  chips: [
    { bg: '#ffdfc9', fg: '#93370f' },
    { bg: '#eadcff', fg: '#5a31c9' },
    { bg: '#e0edb4', fg: '#3f5a10' },
    { bg: '#d3efe9', fg: '#14645d' },
    { bg: '#dae7f8', fg: '#2a549f' },
  ],
};

export const dark: Colors = {
  ink: '#f5eedb',
  muted: '#c9c2af',
  cream: '#121110',
  card: '#1e1c18',
  line: '#3b372e',
  accent: '#cbbcff',
  coral: '#f5eedb',
  green: '#a6d98c',
  teal: '#7eddd3',
  danger: '#ffb4ab',
  onAccent: '#161616',
  warm: '#3a2420',
  wash: '#26231d',
  photo: '#5a2f50',
  shadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
  tint: { yellow: '#453a12', pink: '#47213e', olive: '#2e3515', blue: '#1c2d43' },
  kind: { exam: '#f0bde4', assignment: '#f6d978', session: '#bfd3ea', task: '#c3d184' },
  side: { bg: '#050505', text: '#f5eedb', muted: '#b1ac9b', on: '#f5eedb', onText: '#141414', brand: '#f0bde4' },
  purple: '#b99ae8',
  onPurple: '#161616',
  blue: BLUE,
  blueLine: 'rgba(185, 205, 233, 0.3)',
  blueWash: 'rgba(185, 205, 233, 0.18)',
  robot: { shell: '#ffffff', edge: '#c9c4b6', screen: '#141414', glow: '#5fe3e8' },
  flame: { outer: '#ff9600', inner: '#ffc800', number: '#2b1400', text: '#ffb347' },
  chips: [
    { bg: '#3d2a1c', fg: '#ffbd94' },
    { bg: '#2c2740', fg: '#d2c6ff' },
    { bg: '#2c3318', fg: '#d2e59b' },
    { bg: '#1d3330', fg: '#9ee6dc' },
    { bg: '#222f44', fg: '#b7ccff' },
  ],
};

export function chipTone(colors: Colors, index: number): ChipTone {
  const i = ((index % colors.chips.length) + colors.chips.length) % colors.chips.length;
  return colors.chips[i];
}

export function palette(mode: 'light' | 'dark'): Colors {
  return mode === 'dark' ? dark : light;
}

function channel(hex: string, i: number): number {
  const n = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
}

export function contrast(a: string, b: string): number {
  const lum = (hex: string) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
