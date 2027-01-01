import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';

const native = Platform.OS !== 'web'; // the native driver does not exist on web

// The copilot's mascot, drawn with Views. It floats, blinks and waves, and its antenna pulses
// faster while it is thinking. It stays still when the device asks for reduced motion.
export default function Robot({ thinking }: { thinking: boolean }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const float = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(true);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => setStill(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (still) return;
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native });
    const loops = [
      Animated.loop(Animated.sequence([to(float, 1, 1400), to(float, 0, 1400)])),
      Animated.loop(Animated.sequence([Animated.delay(2600), to(blink, 0.1, 90), to(blink, 1, 110)])),
    ];
    loops.forEach((l) => l.start());
    return () => { loops.forEach((l) => l.stop()); float.setValue(0); blink.setValue(1); };
  }, [still, float, blink]);

  useEffect(() => {
    if (still) return;
    const half = thinking ? 250 : 900;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: half, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 0, duration: half, useNativeDriver: native }),
    ]));
    loop.start();
    return () => { loop.stop(); pulse.setValue(0); };
  }, [still, thinking, pulse]);

  const lift = float.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });
  const wave = (from: number) => float.interpolate({ inputRange: [0, 1], outputRange: [`${from}deg`, `${from * 2.5}deg`] });

  return (
    // Decoration only: screen readers skip it.
    <View style={styles.stage} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.robot, { transform: [{ translateY: lift }] }]}>
        <Animated.View style={[styles.bulb, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]} />
        <View style={styles.stalk} />
        <View style={styles.headRow}>
          <View style={styles.ear} />
          <View style={styles.head}>
            <View style={styles.visor}>
              <View style={styles.eyes}>
                <Animated.View style={[styles.eye, { transform: [{ scaleY: blink }] }]} />
                <Animated.View style={[styles.eye, { transform: [{ scaleY: blink }] }]} />
              </View>
              <View style={styles.mouth} />
            </View>
          </View>
          <View style={styles.ear} />
        </View>
        <View style={styles.bodyRow}>
          <Animated.View style={[styles.arm, { transform: [{ rotate: wave(14) }] }]} />
          <View style={styles.body}><View style={styles.button} /></View>
          <Animated.View style={[styles.arm, { transform: [{ rotate: wave(-14) }] }]} />
        </View>
      </Animated.View>
      <View style={styles.shadow} />
    </View>
  );
}

function makeStyles(colors: Colors) {
  const { shell, edge, screen, glow } = colors.robot;
  return StyleSheet.create({
    stage: { alignItems: 'center', paddingTop: 12, gap: 6 },
    robot: { alignItems: 'center' },
    bulb: { width: 12, height: 12, borderRadius: 6, backgroundColor: glow },
    stalk: { width: 3, height: 12, backgroundColor: edge },
    headRow: { flexDirection: 'row', alignItems: 'center' },
    ear: { width: 12, height: 34, borderRadius: 6, backgroundColor: screen, marginHorizontal: -3, zIndex: 1 },
    head: { width: 108, height: 82, borderRadius: 36, backgroundColor: shell, borderWidth: 2, borderColor: edge, alignItems: 'center', justifyContent: 'center' },
    visor: { width: 84, height: 54, borderRadius: 24, backgroundColor: screen, alignItems: 'center', justifyContent: 'center', gap: 6 },
    eyes: { flexDirection: 'row', gap: 18 },
    eye: { width: 16, height: 10, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderWidth: 3, borderBottomWidth: 0, borderColor: glow },
    mouth: { width: 20, height: 9, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, borderWidth: 3, borderTopWidth: 0, borderColor: glow },
    bodyRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4, gap: 4 },
    arm: { width: 14, height: 34, borderRadius: 7, marginTop: 8, backgroundColor: shell, borderWidth: 2, borderColor: edge },
    body: { width: 68, height: 56, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, backgroundColor: shell, borderWidth: 2, borderColor: edge, alignItems: 'center' },
    button: { width: 14, height: 14, borderRadius: 7, marginTop: 12, borderWidth: 3, borderColor: glow },
    shadow: { width: 60, height: 8, borderRadius: 30, backgroundColor: colors.line },
  });
}
