import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';

// FR-6.5: name only. Email change is out of v1.
export default function ProfileScreen({ email }: { email: string }) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setName(data.user?.user_metadata?.name ?? ''));
  }, []);

  async function save() {
    if (!name.trim()) return setMessage('Name cannot be empty.');
    const { error } = await supabase.auth.updateUser({ data: { name: name.trim() } });
    setMessage(error ? error.message : 'Saved.');
  }

  return (
    <View style={styles.container}>
      <Text style={styles.meta}>{email}</Text>
      <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} />
      <Pressable style={styles.button} onPress={save}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      {message && <Text style={styles.meta}>{message}</Text>}
      <Pressable onPress={() => supabase.auth.signOut()}>
        <Text style={styles.link}>Log out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 8 },
  meta: { color: '#666' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 16 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { color: '#2563eb', marginTop: 16 },
});
