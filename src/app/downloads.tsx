import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Trash2 } from 'lucide-react-native';

import { EmptyState } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration } from '@/lib/subsonic';
import { entryToSong, formatBytes } from '@/services/downloads';
import { playSongs } from '@/services/playback';
import { useDownloads } from '@/store/use-downloads';
import { useStore } from '@/store/use-store';

/**
 * Downloads / storage management: everything downloaded for offline
 * listening, total size, per-item delete, clear all. Downloaded
 * tracks play from here exactly like streamed ones (local file is
 * preferred by the playback resolver anyway).
 */
export default function DownloadsScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const session = useStore((s) => s.session);
  const entriesMap = useDownloads((s) => s.entries);
  const remove = useDownloads((s) => s.remove);
  const clearAll = useDownloads((s) => s.clearAll);
  const refresh = useDownloads((s) => s.refresh);
  const lastError = useDownloads((s) => s.lastError);
  const [freeSpace, setFreeSpace] = useState<number | null>(null);

  useEffect(() => {
    void refresh();
    FileSystem.getFreeDiskStorageAsync()
      .then(setFreeSpace)
      .catch(() => {});
  }, [refresh]);

  const entries = useMemo(
    () => Object.values(entriesMap).sort((a, b) => b.downloadedAt - a.downloadedAt),
    [entriesMap],
  );
  const total = entries.reduce((sum, e) => sum + (e.size ?? 0), 0);
  const songs = entries.map(entryToSong);

  function confirmClearAll() {
    Alert.alert(
      'Remove all downloads?',
      `${entries.length} tracks (${formatBytes(total)}) will be deleted from this phone. They stay on your server.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove all', style: 'destructive', onPress: () => void clearAll() },
      ],
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Downloads" back />
      <View style={styles.summary}>
        <Text style={styles.summaryMain}>
          {entries.length} tracks · {formatBytes(total)} on this phone
        </Text>
        <Text style={styles.summarySub}>
          {freeSpace != null ? `${formatBytes(freeSpace)} free on device` : ''}
          {lastError ? ` · ${lastError}` : ''}
        </Text>
        {entries.length > 0 ? (
          <Pressable onPress={confirmClearAll} style={styles.clearButton}>
            <Text style={styles.clearText}>Clear all downloads</Text>
          </Pressable>
        ) : null}
      </View>
      {entries.length === 0 ? (
        <EmptyState
          title="No downloads yet"
          body="Download a song, album, or playlist while you're on your tailnet, and it'll play anywhere — no connection needed."
        />
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(e) => e.trackId}
          renderItem={({ item, index }) => (
            <View style={styles.row}>
              <Pressable
                style={styles.rowMain}
                onPress={() => {
                  if (session) void playSongs(session, songs, index, 'Downloads');
                }}>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {item.artist} — {item.album}
                  </Text>
                </View>
                <Text style={styles.rowMeta}>
                  {formatDuration(item.duration)} · {formatBytes(item.size)}
                </Text>
              </Pressable>
              <Pressable
                hitSlop={8}
                style={styles.deleteButton}
                onPress={() => void remove(item.trackId)}>
                <Trash2 size={17} color={theme.danger} />
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  summary: { paddingHorizontal: 16, paddingBottom: 10, gap: 3 },
  summaryMain: { color: t.text, fontSize: 15, fontWeight: '600' },
  summarySub: { color: t.textSecondary, fontSize: 12 },
  clearButton: { alignSelf: 'flex-start', marginTop: 6, paddingVertical: 4 },
  clearText: { color: t.danger, fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1 },
  rowTitle: { color: t.text, fontSize: 15, fontWeight: '500' },
  rowSub: { color: t.textSecondary, fontSize: 13, marginTop: 1 },
  rowMeta: { color: t.textFaint, fontSize: 12 },
  deleteButton: { padding: 8 },
});
