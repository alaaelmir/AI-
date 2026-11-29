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
        placeholderTextColor="#b3ada3"
        {...input}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// A form that folds away behind one button, so the list below gets the screen.
export function FoldingForm({ open, onToggle, openLabel, title, children }: {
  open: boolean;
  onToggle: (open: boolean) => void;
  openLabel: string;
  title: string;
  children: ReactNode;
}) {
  if (!open) {
    return (
      <Pressable accessibilityRole="button" onPress={() => onToggle(true)} style={styles.opener}>
        <Text style={styles.openerText}>+ {openLabel}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.panel}>
      <View style={styles.panelHead}>
        <Text style={styles.panelTitle}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={() => onToggle(false)}>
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
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: ink,
  },
  inputError: { borderColor: '#d64545' },
  hint: { color: muted, fontSize: 12 },
  error: { color: '#b00020', fontSize: 12 },
  opener: {
    alignSelf: 'flex-start', backgroundColor: accent, borderRadius: 999,
    paddingVertical: 10, paddingHorizontal: 18, marginBottom: 12,
  },
  openerText: { color: '#fff', fontWeight: '700' },
  panel: { gap: 10, marginBottom: 16, backgroundColor: card, borderRadius: 20, padding: 16, boxShadow: cardShadow },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { color: ink, fontWeight: '800', fontSize: 16 },
  close: { color: coral, fontWeight: '700' },
});
