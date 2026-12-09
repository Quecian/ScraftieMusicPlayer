import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/store/use-store';

/**
 * Fix (2026-11-27): tapping the media notification opens
 * scraftiemusic://notification.click. Without this route Expo Router
 * landed on "Unmatched Route — Page could not be found." This screen
 * exists only to bounce onward.
 *
 * Updated for the sheet architecture: Now Playing is no longer a
 * route, so this opens the player SHEET over the library instead of
 * replacing to /player.
 */
export default function NotificationClickScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const openPlayer = useStore((s) => s.openPlayer);

  useEffect(() => {
    openPlayer();
    router.replace('/');
  }, [openPlayer]);

  return <View style={styles.root} />;
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.background },
});
