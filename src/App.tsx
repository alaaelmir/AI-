import { Session } from '@supabase/supabase-js';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ErrorNotice } from './components/Form';
import { ThemeProvider, useTheme } from './lib/ThemeProvider';
import { offlineCache, useOnline } from './lib/offline';
import type { SavedUser } from './lib/offline-cache';
import { supabase } from './lib/supabase';
import AuthScreen from './screens/AuthScreen';
import HomeScreen from './screens/HomeScreen';
import OfflineScreen from './screens/OfflineScreen';

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}

function AppShell() {
  const { colors, mode } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // Who the saved lectures belong to; set while signed in on this device.
  const [savedUser, setSavedUser] = useState<SavedUser | null>(null);
  const [reading, setReading] = useState(false);
  const online = useOnline();
  // Opened without a connection: the normal screens could load nothing.
  const startedOffline = useRef(!online);

  const start = useCallback(async () => {
    setFailed(false);
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      setSession(data.session);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    start();
    offlineCache.user().then(setSavedUser);
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      // Logging out deletes the saved lectures. A failed refresh while offline does not sign out.
      if (event === 'SIGNED_OUT') {
        setSavedUser(null);
        offlineCache.clear().catch(() => {});
      } else if (next) {
        const user = { id: next.user.id, email: next.user.email ?? '' };
        setSavedUser(user);
        offlineCache.setUser(user).catch(() => {});
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [start]);

  useEffect(() => {
    if (!online) return;
    setReading(false);
    // Reconnected after starting offline: load the session again.
    if (startedOffline.current) { startedOffline.current = false; start(); }
  }, [online, start]);

  // Production web only, so the dev server is never served from a cache.
  useEffect(() => {
    if (Platform.OS !== 'web' || __DEV__ || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').catch(() => console.warn('Offline support is not available.'));
  }, []);

  // React Native Web removes the browser focus ring. Keyboard users need a visible one (WCAG 2.4.7).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    // An input marked ringless sits in a box that draws the focus ring for it.
    style.textContent = `:focus{outline:2px solid ${colors.ink};outline-offset:2px;}[data-ringless]:focus{outline:none;}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, [colors.ink]);

  // Before the loading check: offline, restoring an expired session can take a long time.
  if (savedUser && ((!online && (!session || startedOffline.current)) || (failed && !session))) {
    return <OfflineScreen offline={!online} />;
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.cream }]}>
        <ActivityIndicator />
      </View>
    );
  }

  if (failed) {
    return (
      <View style={[styles.center, { backgroundColor: colors.cream }]}>
        <ErrorNotice message="Could not start the app. Check your connection and try again." onRetry={start} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {session ? (
        <View style={styles.full}>
          {!online && !reading && (
            <View accessibilityRole="alert" style={[styles.offline, { backgroundColor: colors.warm }]}>
              <Text style={[styles.offlineText, { color: colors.danger }]}>You are offline. Changes will not be saved.</Text>
              <Pressable accessibilityRole="button" style={styles.offlineButton} onPress={() => setReading(true)}>
                <Text style={[styles.offlineLink, { color: colors.coral }]}>Read saved lectures</Text>
              </Pressable>
            </View>
          )}
          {/* Hidden, not removed, so a dropped connection does not lose what was typed. */}
          <View style={[styles.full, reading && styles.hidden]}>
            <HomeScreen email={session.user.email ?? ''} />
          </View>
          {reading && <OfflineScreen offline={!online} onBack={() => setReading(false)} />}
        </View>
      ) : (
        <AuthScreen />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#f4f1ea' },
  full: { flex: 1 },
  hidden: { display: 'none' },
  offline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 8, backgroundColor: '#fff4f0' },
  offlineText: { color: '#b00020', fontWeight: '700' },
  offlineButton: { minHeight: 44, justifyContent: 'center' },
  offlineLink: { color: '#c43418', fontWeight: '700', textDecorationLine: 'underline' },
});
