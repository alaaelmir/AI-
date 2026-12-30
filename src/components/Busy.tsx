import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createGuard } from '../lib/busy';
import { accent } from '../lib/design';

// Spinner shown instead of an empty state while the first load is running.
export function Loading() {
  return (
    <View style={styles.box} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <ActivityIndicator color={accent} />
    </View>
  );
}

// Runs `load` on mount (and when it changes) and reports when the first run has
// finished, success or failure, so screens do not show "nothing here" too early.
export function useFirstLoad(load: () => Promise<unknown>): boolean {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    load().finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [load]);
  return loaded;
}

// `busy` drives the disabled button; `submit(fn)` runs fn once and drops taps
// that arrive while it is still running.
export function useSubmit() {
  const guard = useRef(createGuard()).current;
  const [busy, setBusy] = useState(false);
  const submit = useCallback(
    (fn: () => Promise<unknown>) => guard(async () => {
      setBusy(true);
      try { await fn(); } finally { setBusy(false); }
    }),
    [guard],
  );
  return [busy, submit] as const;
}

const styles = StyleSheet.create({ box: { paddingVertical: 24, alignItems: 'center' } });
