import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { accent, card, cardShadow, coral, ink, line, muted } from '../lib/design';

// A text input with a visible label above it. Placeholders vanish while typing,
// so the label is what tells the user which field they are in.
export function Field({ label, hint, error, style, ...input }: TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
}) {
  return (
    <View style={[styles.field, style as object]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={muted}
        {...input}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// An error banner that screen readers announce. With onRetry it also offers a Retry
// button, so a failed load is never a dead end.
export function ErrorNotice({ message, onRetry, style }: {
  message: string;
  onRetry?: () => void;
  style?: object;
}) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.notice, style]}>
      <Text style={styles.noticeText}>{message}</Text>
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}

// A form that folds away behind one button, so the list below gets the screen.
export function FoldingForm({ open, onToggle, openLabel, icon, title, children }: {
  open: boolean;
  onToggle: (open: boolean) => void;
  openLabel: string;
  icon?: string; // shown instead of "+" on a button that does not add anything
  title: string;
  children: ReactNode;
}) {
  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={icon ? openLabel : undefined}
        onPress={() => onToggle(true)} style={styles.opener}>
        <Text style={styles.openerText}>{icon ?? '+'} {openLabel}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <Text style={styles.panelTitle}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={() => onToggle(false)} style={styles.closeHit}>
          <Text style={styles.close}>Close</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  label: { color: ink, fontWeight: '700', fontSize: 13 },
  input: {
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: line, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: ink, minHeight: 44,
  },
  inputError: { borderColor: '#d64545' },
  hint: { color: muted, fontSize: 12 },
  error: { color: '#b00020', fontSize: 12 },
  opener: {
    alignSelf: 'flex-start', backgroundColor: accent, borderRadius: 999,
    minHeight: 44, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 18, marginBottom: 12,
  },
  openerText: { color: '#fff', fontWeight: '700' },
  panel: { gap: 10, marginBottom: 16, backgroundColor: card, borderRadius: 20, padding: 16, boxShadow: cardShadow },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { color: ink, fontWeight: '800', fontSize: 16 },
  closeHit: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' },
  close: { color: coral, fontWeight: '700' },
  notice: { gap: 8, backgroundColor: '#fff4f0', borderRadius: 14, padding: 14, marginBottom: 12 },
  noticeText: { color: '#b00020', fontWeight: '600' },
  retry: {
    alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center',
    backgroundColor: coral, borderRadius: 999, paddingHorizontal: 18,
  },
  retryText: { color: '#fff', fontWeight: '700' },
});
