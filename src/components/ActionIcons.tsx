import { createElement } from 'react';
import { Platform, Text, View } from 'react-native';

// Small icons drawn with Views, so they take any colour and need no icon library.
export function ShareIcon({ color }: { color: string }) {
  const dot = { position: 'absolute', width: 7, height: 7, borderRadius: 4, backgroundColor: color } as const;
  const bar = { position: 'absolute', left: 3.3, width: 13.4, height: 2, backgroundColor: color } as const;
  return (
    <View style={{ width: 20, height: 20 }}>
      <View style={[bar, { top: 6, transform: [{ rotate: '-26.57deg' }] }]} />
      <View style={[bar, { top: 12, transform: [{ rotate: '26.57deg' }] }]} />
      <View style={[dot, { left: 0, top: 6.5 }]} />
      <View style={[dot, { left: 13, top: 0.5 }]} />
      <View style={[dot, { left: 13, top: 12.5 }]} />
    </View>
  );
}

// Lucide icons (ISC licence, lucide.dev): their paths, so no icon library is needed.
// SVG is drawn on web only; the phone app would need react-native-svg, so it shows a character.
function lucide(name: string, paths: string[], color: string, size: number, fallback: string) {
  if (Platform.OS !== 'web') return <Text style={{ color, fontWeight: '800' }}>{fallback}</Text>;
  return createElement('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 2,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, 'data-icon': name,
  }, ...paths.map((d) => createElement('path', { key: d, d })));
}

export function CloudUploadIcon({ color, size = 20 }: { color: string; size?: number }) {
  return lucide('cloud-upload', ['M12 13v8', 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', 'm8 17 4-4 4 4'], color, size, '↑');
}

export function ShieldIcon({ color, size = 18 }: { color: string; size?: number }) {
  return lucide('shield-check', ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'], color, size, '✓');
}

export function GraduationCapIcon({ color, size = 18 }: { color: string; size?: number }) {
  return lucide('graduation-cap', ['M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z', 'M22 10v6', 'M6 12.5V16a6 3 0 0 0 12 0v-3.5'], color, size, '▲');
}

export function SearchIcon({ color, size = 18 }: { color: string; size?: number }) {
  return lucide('search', ['M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 'm21 21-4.3-4.3'], color, size, '⌕');
}

export function UserIcon({ color, size = 14 }: { color: string; size?: number }) {
  return lucide('user', ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'], color, size, '•');
}

export function CalendarIcon({ color, size = 14 }: { color: string; size?: number }) {
  return lucide('calendar', ['M8 2v4', 'M16 2v4', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 10h18'], color, size, '•');
}

export function FileTextIcon({ color, size = 14 }: { color: string; size?: number }) {
  return lucide('file-text', ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M16 13H8', 'M16 17H8'], color, size, '•');
}

export function PencilIcon({ color, size = 14 }: { color: string; size?: number }) {
  return lucide('pencil', ['M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z', 'm15 5 4 4'], color, size, '✎');
}

export function TrashIcon({ color, size = 14 }: { color: string; size?: number }) {
  return lucide('trash', ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'], color, size, '✕');
}

// A floppy disk.
export function SaveIcon({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderWidth: 2, borderColor: color, borderRadius: 4, alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ width: size * 0.45, height: size * 0.28, backgroundColor: color }} />
      <View style={{ width: size * 0.55, height: size * 0.32, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} />
    </View>
  );
}
