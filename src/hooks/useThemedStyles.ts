import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../ThemeContext';
import type { AppTheme } from '../theme';

// React Native's strict TypeScript API (default since RN 0.88) no longer exports
// `StyleSheet.NamedStyles`; derive the accepted shape from `StyleSheet.create`.
type NamedStyles = Parameters<typeof StyleSheet.create>[0];

export function useThemedStyles<T extends NamedStyles>(
  styleFn: (theme: AppTheme) => T,
): T {
  const { theme } = useTheme();
  return useMemo(() => StyleSheet.create(styleFn(theme)), [theme, styleFn]);
}
