// Registers this phone for push notifications (#193, ADR 0017). Permission is asked for only in
// enablePush(), when the student turns the switch on.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// iPhone waits for an Apple developer account.
export const canPush: boolean = Platform.OS === 'android';

// Kept on the phone so it can be removed without asking Expo for it again.
const KEY = 'push:token';

export async function isPushOn(): Promise<boolean> {
  const token = await AsyncStorage.getItem(KEY);
  if (!token) return false;
  // Row security shows only the signed-in student's phones.
  const { data } = await supabase.from('push_tokens').select('token').eq('token', token).maybeSingle();
  return !!data && (await Notifications.getPermissionsAsync()).granted;
}

// Returns what went wrong, or null.
export async function enablePush(): Promise<string | null> {
  try {
    // Android 13 shows the permission prompt only once a channel exists.
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
    if (!granted) return 'Allow notifications for this app in the phone settings, then try again.';

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return 'This build has no Expo project ID (see docs/setup.md).';
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

    const { error } = await supabase.rpc('register_push_token', { p_token: token });
    if (error) return 'Could not save this phone. Try again.';
    await AsyncStorage.setItem(KEY, token);
    return null;
  } catch {
    return 'Could not turn on phone notifications. Check your connection and try again.';
  }
}

// Also called on sign-out, so the next person on this phone does not get these reminders.
export async function disablePush(): Promise<string | null> {
  const token = await AsyncStorage.getItem(KEY);
  if (!token) return null;
  const { error } = await supabase.from('push_tokens').delete().eq('token', token);
  if (error) {
    // Offline: stop delivery on the phone itself; send-push then drops the dead token.
    try {
      await Notifications.unregisterForNotificationsAsync();
    } catch {
      return 'Could not turn off phone notifications. Check your connection and try again.';
    }
  }
  await AsyncStorage.removeItem(KEY);
  return null;
}
