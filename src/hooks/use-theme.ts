/**
 * The active theme palette (theme system, 2026-12-08).
 *
 * Reads the persisted `theme` pref through usePrefs(), so a change
 * in Settings re-renders every consumer live — screens, drawer,
 * sheets, mini player — with no restart. All palettes share one
 * token vocabulary (see src/constants/theme.ts), so consumers just
 * read theme.background / theme.amber / etc.
 */

import { themeById, type ThemePalette } from '@/constants/theme';
import { usePrefs } from '@/services/prefs';

export function useTheme(): ThemePalette {
  const prefs = usePrefs();
  return themeById(prefs.theme);
}
