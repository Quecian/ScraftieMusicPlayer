import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { EmptyState, ErrorState, SongRow } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import { SkeletonDetail } from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  formatDuration,
  getPlaylist,
  type Playlist,
  type Song,
} from '@/lib/subsonic';
import { playSongs } from '@/services/playback';
import { useDownloads } from '@/store/use-downloads';
import { useStore } from '@/store/use-store';

export default function PlaylistScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useStore((s) => s.session);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bulkLabel = useDownloads((s) => s.bulkLabel);
  const bulkProgress = useDownloads((s) => s.bulkProgress);
  const downloadMany = useDownloads((s) => s.downloadMany);
  const entries = useDownloads((s) => s.entries);

  useEffect(() => {
    if (!session || !id) return;
    (async () => {
      try {
        const result = await getPlaylist(session, id);
        setPlaylist(result.playlist);
        setSongs(result.songs);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load this playlist.');
      }
    })();
  }, [session, id]);

  // One opaque root across every state (navigation pass,
  // 2026-12-08): container and header stay mounted; the body
  // swaps between the skeleton, the error, and the loaded list.
  // The old shape returned bare state components as the root for
  // the signed-out and error states and a spinner root while
  // loading.
  if (!session) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Playlist" back />
        <EmptyState title="Not connected" body="Log in from the library first." />
      </View>
    );
  }

  const art = playlist ? coverArtUrl(session, playlist.coverArt, 600) : undefined;
  const totalDuration = songs.reduce((sum, s) => sum + (s.duration ?? 0), 0);
  const downloadedCount = songs.filter((s) => entries[s.id]).length;
  const allDownloaded = songs.length > 0 && downloadedCount === songs.length;
  const downloading = playlist != null && bulkLabel === playlist.name;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Playlist" back />
      {error ? (
        <ErrorState message={error} />
      ) : !playlist ? (
        <SkeletonDetail artSize={200} rows={6} />
      ) : (
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        ListHeaderComponent={
          <View style={styles.header}>
            {art ? (
              <Image source={{ uri: art }} style={styles.art} />
            ) : (
              <View style={[styles.art, styles.artFallback]}>
                <Text style={styles.artGlyph}>≣</Text>
              </View>
            )}
            <Text style={styles.title}>{playlist.name}</Text>
            <Text style={styles.meta}>
              {songs.length} songs · {formatDuration(totalDuration)}
              {downloadedCount > 0 ? ` · ${downloadedCount} downloaded` : ''}
            </Text>
            <View style={styles.actions}>
              <Pressable
                style={styles.playAll}
                onPress={() => void playSongs(session, songs, 0, playlist.name)}>
                <Text style={styles.playAllText}>▶ Play</Text>
              </Pressable>
              <Pressable
                style={[styles.downloadAll, (allDownloaded || downloading) && styles.disabled]}
                disabled={allDownloaded || downloading}
                onPress={() => void downloadMany(session, songs, playlist.name)}>
                <Text style={styles.downloadAllText}>
                  {allDownloaded
                    ? 'Downloaded'
                    : downloading
                      ? `Downloading ${Math.round(bulkProgress * 100)}%`
                      : 'Download all'}
                </Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={({ item, index }) => (
          <SongRow
            session={session}
            song={item}
            queue={songs}
            index={index}
            sourceLabel={playlist.name}
          />
        )}
      />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  header: { alignItems: 'center', padding: 20, gap: 6 },
  art: { width: 200, height: 200, borderRadius: 12, backgroundColor: t.backgroundElement, marginBottom: 10 },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  artGlyph: { color: t.amber, fontSize: 44 },
  title: { color: t.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  meta: { color: t.textSecondary, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  playAll: { backgroundColor: t.amber, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 11 },
  playAllText: { color: t.onAccent, fontSize: 15, fontWeight: '700' },
  downloadAll: {
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: t.amberDim,
  },
  downloadAllText: { color: t.amber, fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.55 },
});
