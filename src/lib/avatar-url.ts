import { supabase } from './supabase';

// Signed URL for the signed-in student's photo, or null when they have none.
export async function loadAvatarUrl(): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase.from('profiles').select('avatar_path').eq('id', auth.user.id).maybeSingle();
  if (error || !data?.avatar_path) return null;
  const signed = await supabase.storage.from('avatars').createSignedUrl(data.avatar_path, 3600);
  return signed.data?.signedUrl ?? null;
}
