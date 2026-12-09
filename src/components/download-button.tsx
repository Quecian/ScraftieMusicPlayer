import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { Check, Download } from 'lucide-react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Song } from '@/lib/subsonic';
import { useStore } from '@/store/use-store';
import { useDownloads } from '@/store/use-downloads';

/**
 * Per-track download state in one button:
 * not downloaded -> amber download icon; downloading -> progress %;
 * downloaded -> amber check (tap again removes it, via the
 * Downloads screen or long-press here is intentionally not hidden —
 * removal lives on the Downloads screen and album header actions).
 */
export function DownloadButton({ song, size = 18 }: { song: Song; size?: number }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const session = useStore((s) => s.session);
  const entry = useDownloads((s) => s.entries[song.id]);
  const progress = useDownloads((s) => s.progress[song.id]);
  const download = useDownloads((s) => s.download);

  if (entry) {
    return <Check size={size} color={theme.amber} style={styles.icon} />;
  }
  if (progress != null) {
    return (
      <Text style={styles.progressText}>{Math.round(progress * 100)}%</Text>
    );
  }
  return (
    <Pressable
      hitSlop={10}
      style={styles.icon}
      onPress={() => {
        if (session) void download(session, song);
      }}>
      <Download size={size} color={theme.textSecondary} />
    </Pressable>
  );
}

export function DownloadSpinner({ color }: { color?: string }) {
  const theme = useTheme();
  return <ActivityIndicator color={color ?? theme.amber} size="small" />;
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  icon: { padding: 4 },
  progressText: { color: t.amber, fontSize: 12, fontWeight: '700', minWidth: 36, textAlign: 'center' },
});
