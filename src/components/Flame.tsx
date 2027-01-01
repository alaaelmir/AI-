import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { useStill } from '../lib/motion';
import { useTheme } from '../lib/ThemeProvider';

const native = Platform.OS !== 'web'; // the native driver does not exist on web

// A flame drawn with Views: a teardrop (a square with one sharp corner, turned) in two colours.
// With flicker, the two layers stretch and sway at different speeds.
export default function Flame({ size, flicker = false }: { size: number; flicker?: boolean }) {
  const { colors } = useTheme();
  const still = useStill() || !flicker;
  const outer = useRef(new Animated.Value(0)).current;
  const inner = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (still) return;
    const loop = (value: Animated.Value, duration: number) => Animated.loop(Animated.sequence(
      [1, 0].map((toValue) => Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: native })),
    ));
    const loops = [loop(outer, 520), loop(inner, 340)];
    loops.forEach((l) => l.start());
    return () => { loops.forEach((l) => l.stop()); outer.setValue(0); inner.setValue(0); };
  }, [still, outer, inner]);

  const layer = (value: Animated.Value, side: number, color: string, bottom: number) => (
    <Animated.View style={{
      position: 'absolute', bottom, width: side, height: side,
      // Stretch upwards from the base, with a slight sway.
      transform: [
        { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -side * 0.06] }) },
        { rotate: value.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
        { scaleY: value.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
      ],
    }}>
      <View style={{
        flex: 1, backgroundColor: color, borderRadius: side / 2, borderTopLeftRadius: side / 12,
        transform: [{ rotate: '45deg' }],
      }} />
    </Animated.View>
  );

  return (
    <View style={{ width: size, height: size * 1.2, alignItems: 'center' }}>
      {layer(outer, size * 0.82, colors.flame.outer, size * 0.09)}
      {layer(inner, size * 0.46, colors.flame.inner, size * 0.13)}
    </View>
  );
}
