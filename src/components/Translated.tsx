import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { tap } from '../lib/design';
import { Colors } from '../lib/theme';
import { useTheme } from '../lib/ThemeProvider';
import { supabase } from '../lib/supabase';
import { BUSY_MESSAGE } from '../lib/provider';

export type Language = 'original' | 'fr' | 'ar';
export const LANGUAGE_OPTIONS: { id: Language; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'fr', label: 'Français' },
  { id: 'ar', label: 'العربية' },
];

// Shows a lecture text in the chosen language (#112). questionIndex picks a quiz explanation;
// without it the summary is translated. The original stays on screen until a translation arrives.
export default function Translated({ documentId, language, original, questionIndex }: {
  documentId: string;
  language: Language;
  original: string | null;
  questionIndex?: number;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  // Keyed by language, so a slow answer for one language is never shown under another.
  const [done, setDone] = useState<{ language: Language; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    if (language === 'original') return;
    void (async () => {
      const { data, error } = await supabase.functions.invoke('translate-text', {
        body: { document_id: documentId, language, question_index: questionIndex },
      });
      const code = error && await error.context?.json?.().then((b: { error?: string }) => b.error, () => undefined);
      if (!current) return;
      if (error) {
        setError(code === 'RateLimited'
          ? 'You reached the daily limit for lecture processing. Try again tomorrow.'
          : code === 'ProviderBusy' ? BUSY_MESSAGE : 'Could not translate this.');
      } else setDone({ language, text: data.translation });
    })();
    return () => { current = false; };
  }, [documentId, language, questionIndex, attempt]);

  const translated = done && done.language === language ? done.text : null;

  return (
    <View style={styles.box}>
      {language !== 'original' && !translated && !error && (
        <View style={styles.row}>
          <ActivityIndicator />
          <Text style={styles.meta}>Translating…</Text>
        </View>
      )}
      {error && (
        <View style={styles.row}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <Pressable accessibilityRole="button" style={tap} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      )}
      <Text accessibilityLiveRegion="polite" style={[styles.text, translated && language === 'ar' && styles.rtl]}>
        {translated ?? original}
      </Text>
    </View>
  );
}

function makeStyles(colors: Colors) {
  return StyleSheet.create({
  box: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  text: { color: colors.ink },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
  meta: { color: colors.muted },
  error: { color: colors.danger },
  link: { color: colors.coral, fontWeight: '700' },
});
}
