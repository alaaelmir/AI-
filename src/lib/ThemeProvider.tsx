import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Colors, palette } from './theme';

const KEY = 'student-companion-theme';

type Theme = {
  mode: 'light' | 'dark';
  colors: Colors;
  setMode: (mode: 'light' | 'dark') => void;
};

const ThemeContext = createContext<Theme>({
  mode: 'light',
  colors: palette('light'),
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((saved) => {
      if (saved === 'dark' || saved === 'light') setModeState(saved);
    }).catch(() => {});
  }, []);

  const value = useMemo<Theme>(() => ({
    mode,
    colors: palette(mode),
    setMode: (next) => {
      setModeState(next);
      AsyncStorage.setItem(KEY, next).catch(() => {});
    },
  }), [mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
