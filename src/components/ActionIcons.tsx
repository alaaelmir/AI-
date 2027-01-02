import { View } from 'react-native';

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

// A floppy disk.
export function SaveIcon({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderWidth: 2, borderColor: color, borderRadius: 4, alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ width: size * 0.45, height: size * 0.28, backgroundColor: color }} />
      <View style={{ width: size * 0.55, height: size * 0.32, borderWidth: 2, borderBottomWidth: 0, borderColor: color }} />
    </View>
  );
}
