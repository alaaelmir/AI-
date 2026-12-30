// Visual helpers for the home layout. Colors stay here so screens and tests share them.

export const ink = '#1c1b19';
export const muted = '#6b665d';
export const cream = '#f4f1ea';
export const card = '#ffffff';
export const line = '#ece7de';
export const accent = '#5c4dff';
export const coral = '#c43418';
export const green = '#2f7a22';
export const teal = '#17766e';

// Every fg/bg pair reaches WCAG AA 4.5:1 (checked in lib.test.ts).
export const CHIP_TONES = [
  { bg: '#ffe8df', fg: '#b8431a' },
  { bg: '#efe4ff', fg: '#6a3df0' },
  { bg: '#e5f6d8', fg: green },
  { bg: '#dff6f2', fg: teal },
  { bg: '#e5f0ff', fg: '#2f5fc4' },
];
export const toneOrange = CHIP_TONES[0];
export const tonePurple = CHIP_TONES[1];
export const toneGreen = CHIP_TONES[2];

// Minimum touch target used by text links and small controls (WCAG 2.5.5 / issue #52).
export const tap = { minWidth: 44, minHeight: 44, justifyContent: 'center' as const };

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
