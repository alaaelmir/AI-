import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useStill } from '../lib/motion';
import { useTheme } from '../lib/ThemeProvider';

const native = Platform.OS !== 'web'; // the native driver does not exist on web

// The focus robot, cut into layers of the same canvas so each part can move on its own.
const LAYERS = {
  base: require('../assets/focus-robot/base.png'),
  head: require('../assets/focus-robot/head.png'),
  hand: require('../assets/focus-robot/hand.png'),
  rays: require('../assets/focus-robot/rays.png'),
  steam: require('../assets/focus-robot/steam.png'),
};

// It nods over its laptop and types while studying; on a pause or a break the hand rests.
// Nothing moves when the device asks for reduced motion.
export default function StudyingRobot({ studying, width }: { studying: boolean; width: number }) {
  const { colors } = useTheme();
  const nod = useRef(new Animated.Value(0)).current;
  const tap = useRef(new Animated.Value(0)).current;
  const steam = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const still = useStill();
  const height = (width * 464) / 600;

  useEffect(() => {
    if (still) return;
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native });
    const loops = [
      Animated.loop(Animated.sequence([to(nod, 1, 1100), to(nod, 0, 1100)])),
      Animated.loop(to(steam, 1, 2400)),
      Animated.loop(Animated.sequence([to(glow, 1, 900), to(glow, 0, 900)])),
    ];
    loops.forEach((l) => l.start());
    return () => { loops.forEach((l) => l.stop()); nod.setValue(0); steam.setValue(0); glow.setValue(0); };
  }, [still, nod, steam, glow]);

  useEffect(() => {
    if (still || !studying) return;
    const to = (toValue: number) => Animated.timing(tap, { toValue, duration: 120, useNativeDriver: native });
    // A burst of keystrokes, then a short think.
    const loop = Animated.loop(Animated.sequence([to(1), to(0), to(1), to(0), to(1), to(0), Animated.delay(500)]));
    loop.start();
    return () => { loop.stop(); tap.setValue(0); };
  }, [still, studying, tap]);

  const move = (value: Animated.Value, by: number) => ({ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, by] }) });
  const layer = [styles.layer, { width, height }];

  return (
    // Decoration only: screen readers skip it.
    <View style={{ width, height }} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.Image source={LAYERS.base} style={layer} resizeMode="contain" />
      <Animated.Image source={LAYERS.hand} style={[...layer, { transform: [move(tap, -2)] }]} resizeMode="contain" />
      <Animated.View style={[...layer, { transform: [move(nod, 3)] }]}>
        <Animated.Image source={LAYERS.head} style={layer} resizeMode="contain" />
        {/* The antenna light. */}
        <Animated.View style={[styles.glow, {
          backgroundColor: colors.robot.glow, width: width * 0.1, height: width * 0.1, borderRadius: width * 0.05,
          left: width * 0.429, top: height * 0.056 - width * 0.05, opacity: Animated.multiply(glow, 0.45),
        }]} />
      </Animated.View>
      <Animated.Image source={LAYERS.rays} resizeMode="contain"
        style={[...layer, { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]} />
      <Animated.Image source={LAYERS.steam} resizeMode="contain"
        style={[...layer, {
          opacity: steam.interpolate({ inputRange: [0, 0.25, 0.7, 1], outputRange: [0, 1, 0.7, 0] }),
          transform: [move(steam, -8)],
        }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0 },
  glow: { position: 'absolute' },
});
