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
  chips: ChipTone[];
};

export const light: Colors = {
  ink: '#1c1b19',
  muted: '#6b665d',
  cream: '#f4f1ea',
  card: '#ffffff',
  line: '#ece7de',
  accent: '#5c4dff',
  coral: '#c43418',
  green: '#2f7a22',
  teal: '#17766e',
  danger: '#b00020',
  onAccent: '#ffffff',
  warm: '#fff4f0',
  wash: '#f8f6f1',
  photo: '#f3d7c4',
  shadow: '0 8px 24px rgba(28, 25, 21, 0.06)',
  chips: [
    { bg: '#ffe8df', fg: '#b8431a' },
    { bg: '#efe4ff', fg: '#6a3df0' },
    { bg: '#e5f6d8', fg: '#2f7a22' },
    { bg: '#dff6f2', fg: '#17766e' },
    { bg: '#e5f0ff', fg: '#2f5fc4' },
  ],
};

export const dark: Colors = {
  ink: '#f4f1ea',
  muted: '#c8c2b6',
  cream: '#12110f',
  card: '#1e1c19',
  line: '#3d3933',
  accent: '#c4beff',
  coral: '#ff9b84',
  green: '#9be08a',
  teal: '#7eddd3',
  danger: '#ffb4ab',
  onAccent: '#12110f',
  warm: '#3a2420',
  wash: '#26231f',
  photo: '#5a4034',
  shadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
  chips: [
    { bg: '#3d2a24', fg: '#ffb199' },
    { bg: '#2c2740', fg: '#d2c6ff' },
    { bg: '#243322', fg: '#b6e6a8' },
    { bg: '#1d3330', fg: '#9ee6dc' },
    { bg: '#243044', fg: '#b7ccff' },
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
