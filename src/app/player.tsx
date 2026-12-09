import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/store/use-store';

/**
 * Route stub — Now Playing is a sheet now (components/player-sheet.tsx),
 * not a screen. This route exists only so deep links and redirects
 * to /player keep resolving: it opens the player sheet and replaces
 * itself with the library underneath it.
 */
export default function PlayerRouteStub() {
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
