// Visual helpers for the home layout. Colors stay here so screens and tests share them.

export const ink = '#1c1b19';
export const muted = '#8a847a';
export const cream = '#f4f1ea';
export const card = '#ffffff';
export const line = '#ece7de';
export const accent = '#5c4dff';
export const coral = '#ff5d3a';

export const CHIP_TONES = [
  { bg: '#ffe8df', fg: '#e25b2a' },
  { bg: '#efe4ff', fg: '#7a4dff' },
  { bg: '#e5f6d8', fg: '#3d8f2f' },
  { bg: '#dff6f2', fg: '#1f8f86' },
  { bg: '#e5f0ff', fg: '#3a6fd8' },
];

export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function firstName(name: string, email: string): string {
  const trimmed = name.trim();
  const raw = trimmed
    ? trimmed.split(/\s+/)[0]
    : (email.split('@')[0]?.split(/[._-]/)[0]?.trim() || 'there');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function initials(name: string, email: string): string {
  const source = name.trim() || email.split('@')[0] || '?';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
  return (letters || source[0] || '?').toUpperCase();
}

export const cardShadow = '0 8px 24px rgba(28, 25, 21, 0.06)';

export function chipTone(index: number): { bg: string; fg: string } {
  const i = ((index % CHIP_TONES.length) + CHIP_TONES.length) % CHIP_TONES.length;
  return CHIP_TONES[i];
}

export function courseMark(name: string, code = ''): string {
  const cleaned = name.replace(/\s*\[demo\]\s*$/i, '').trim();
  return (cleaned[0] ?? code[0] ?? '?').toUpperCase();
}
