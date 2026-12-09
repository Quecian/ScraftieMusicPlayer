import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/store/use-store';

/**
 * Route stub — Up Next is a sheet now (components/player-sheet.tsx),
 * not a screen. This route exists only so deep links and redirects
 * to /queue keep resolving: it opens the queue sheet and replaces
 * itself with the library underneath it.
 */
export default function QueueRouteStub() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const openQueue = useStore((s) => s.openQueue);

  useEffect(() => {
    openQueue();
    router.replace('/');
  }, [openQueue]);

  return <View style={styles.root} />;
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.background },
});
