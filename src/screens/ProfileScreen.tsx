import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSubmit } from '../components/Busy';
import { Field } from '../components/Form';
import { card, cardShadow, coral, ink, initials, muted, tap } from '../lib/design';
import { supabase } from '../lib/supabase';

// FR-6.5: name only. Email change is out of v1.
export default function ProfileScreen({ email }: { email: string }) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setName(data.user?.user_metadata?.name ?? ''));
  }, []);

  const [saving, submitSave] = useSubmit();

  async function save() {
    if (!name.trim()) return setMessage('Name cannot be empty.');
    const { error } = await supabase.auth.updateUser({ data: { name: name.trim() } });
    setMessage(error ? error.message : 'Saved.');
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.photo}><Text style={styles.photoText}>{initials(name, email)}</Text></View>
        <Text accessibilityRole="header" style={styles.title}>{name.trim() || email}</Text>
        <Text style={styles.meta}>{email}</Text>
        <Field label="Name" placeholder="Your name" value={name} onChangeText={setName} />
        <Pressable accessibilityRole="button" style={[styles.button, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => submitSave(save)}>
          <Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save'}</Text>
        </Pressable>
        {message && <Text style={styles.meta}>{message}</Text>}
        <Pressable accessibilityRole="button" style={tap} onPress={() => supabase.auth.signOut()}>
          <Text style={styles.link}>Log out</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: { backgroundColor: card, borderRadius: 24, padding: 24, gap: 12, alignItems: 'center', boxShadow: cardShadow },
  photo: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#f3d7c4', alignItems: 'center', justifyContent: 'center' },
  photoText: { fontSize: 28, fontWeight: '800', color: ink },
  title: { fontSize: 22, fontWeight: '800', color: ink },
  meta: { color: muted },
  input: { alignSelf: 'stretch', backgroundColor: '#f4f1ea', borderRadius: 16, padding: 14, fontSize: 16, color: ink },
  button: { alignSelf: 'stretch', backgroundColor: coral, borderRadius: 999, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  link: { color: coral, fontWeight: '700', marginTop: 8 },
});
