import { Session } from '@supabase/supabase-js';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { ErrorNotice } from './components/Form';
import { supabase } from './lib/supabase';
import AuthScreen from './screens/AuthScreen';
import HomeScreen from './screens/HomeScreen';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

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
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => sub.subscription.unsubscribe();
  }, [start]);

  // React Native Web removes the browser focus ring. Keyboard users need a visible one (WCAG 2.4.7).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent = ':focus{outline:2px solid #5c4dff;outline-offset:2px;}';
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (failed) {
    return (
      <View style={styles.center}>
        <ErrorNotice message="Could not start the app. Check your connection and try again." onRetry={start} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="auto" />
      {session ? (
        <HomeScreen email={session.user.email ?? ''} />
      ) : (
        <AuthScreen />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#f4f1ea' },
});
