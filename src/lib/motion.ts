import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// True until the device says motion is welcome, so nothing moves for someone who asked it not to.
export function useStill(): boolean {
  const [still, setStill] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => setStill(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  return still;
}
