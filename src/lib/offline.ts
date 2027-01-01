// The app's offline copies, and whether the browser says it has a connection.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createOfflineCache } from './offline-cache';

export const offlineCache = createOfflineCache(AsyncStorage);

const onWeb = Platform.OS === 'web' && typeof window !== 'undefined';

// Native has no check without a new package, so it always reads as online there.
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => !onWeb || navigator.onLine);
  useEffect(() => {
    if (!onWeb) return;
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    update();
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}
