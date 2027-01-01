import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Field } from '../components/Form';
import { tap } from '../lib/design';
import { useTheme } from '../lib/ThemeProvider';
import type { Colors } from '../lib/theme';
import { supabase } from '../lib/supabase';

type Mode = 'login' | 'register';

export default function AuthScreen() {
  const { colors: c } = useTheme();
  const styles = makeStyles(c);
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  function fail(text: string) {
    setMessage({ text, ok: false });
  }

  async function submit() {
    setMessage(null);
    if (!email.trim() || password.length < 8) {
      fail('Enter an email and a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    const creds = { email: email.trim(), password };
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword(creds);
      if (error) fail(error.message);
    } else {
      if (!name.trim()) {
        fail('Enter your name.');
        setBusy(false);
        return;
      }
      const { data, error } = await supabase.auth.signUp({ ...creds, options: { data: { name: name.trim() } } });
      if (error) fail(error.message);
      else if (!data.session) setMessage({ text: 'Check your email to confirm your account, then log in.', ok: true });
    }
    setBusy(false);
  }

  return (
    <View style={styles.container} role="main">
      <View style={styles.card}>
      <View style={styles.logo}><Text style={styles.logoMark}>✿</Text></View>
      <Text accessibilityRole="header" style={styles.title}>Student Companion</Text>
      {mode === 'register' && (
        <Field label="Name" placeholder="Your name" autoComplete="name" value={name} onChangeText={setName} />
      )}
      <Field
        label="Email"
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Field
        label="Password"
        hint="8+ characters"
        placeholder="Password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        returnKeyType="go"
        onSubmitEditing={submit}
        value={password}
        onChangeText={setPassword}
      />
      {message && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={message.ok ? styles.success : styles.error}>
          {message.text}
        </Text>
      )}
      <Pressable accessibilityRole="button" style={[styles.button, busy && styles.disabled]} onPress={submit} disabled={busy}>
        {busy ? (
          <ActivityIndicator color={c.onAccent} />
        ) : (
          <Text style={styles.buttonText}>{mode === 'login' ? 'Log in' : 'Register'}</Text>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" style={tap} onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setMessage(null); }}>
        <Text style={styles.link}>
          {mode === 'login' ? 'No account? Register' : 'Have an account? Log in'}
        </Text>
      </Pressable>
      </View>
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: c.cream },
  card: { width: '100%', maxWidth: 420, backgroundColor: c.card, borderRadius: 28, padding: 28, gap: 12, boxShadow: '0 8px 24px rgba(28, 25, 21, 0.06)' },
  logo: { alignSelf: 'center', width: 52, height: 52, borderRadius: 18, backgroundColor: c.coral, alignItems: 'center', justifyContent: 'center' },
  logoMark: { color: c.onAccent, fontSize: 26 },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center', color: c.ink, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, fontSize: 16, backgroundColor: c.cream },
  error: { color: c.danger },
  success: { color: c.green },
  button: { backgroundColor: c.accent, borderRadius: 999, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: c.onAccent, fontWeight: '700', fontSize: 16 },
  link: { color: c.accent, textAlign: 'center', marginTop: 8 },
  });
}
