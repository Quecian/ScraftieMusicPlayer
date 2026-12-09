import { useEffect, useState, useMemo } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useActiveTrack } from 'react-native-track-player';

import { DownloadButton } from '@/components/download-button';
import { ScreenHeader } from '@/components/screen-header';
import { SkeletonDetail } from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  formatDuration,
  getAlbum,
  type Album,
  type Song,
} from '@/lib/subsonic';
import { playSongs } from '@/services/playback';
import { useDownloads } from '@/store/use-downloads';
import { useStore } from '@/store/use-store';

export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useStore((s) => s.session);
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const activeTrack = useActiveTrack();
  const [album, setAlbum] = useState<Album | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bulkLabel = useDownloads((s) => s.bulkLabel);
  const bulkProgress = useDownloads((s) => s.bulkProgress);
  const downloadMany = useDownloads((s) => s.downloadMany);
  const entries = useDownloads((s) => s.entries);
  const lastError = useDownloads((s) => s.lastError);

  useEffect(() => {
    if (!session || !id) return;
    (async () => {
      try {
        const result = await getAlbum(session, id);
        const sorted = [...result.songs].sort((a, b) => {
          const disc = (a.discNumber ?? 1) - (b.discNumber ?? 1);
          if (disc !== 0) return disc;
          return (a.track ?? 0) - (b.track ?? 0);
        });
        setAlbum(result.album);
        setSongs(sorted);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load this album.');
      }
    })();
  }, [session, id]);

  // One opaque root across every state (navigation pass,
  // 2026-12-08): the container and header never unmount; only the
  // body swaps between the skeleton (cover block + lines, painted
  // on the first frame), the error, and the loaded list. The old
  // shape returned three different roots for those states, the
  // loading one a bare spinner.
  if (!session) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Album" back />
        <View style={styles.center}>
          <Text style={styles.hint}>Log in from the library screen first.</Text>
        </View>
      </View>
    );
  }

  const art = album ? coverArtUrl(session, album.coverArt, 600) : undefined;
  const totalDuration = songs.reduce((sum, s) => sum + (s.duration ?? 0), 0);
  const downloadedCount = songs.filter((s) => entries[s.id]).length;
  const allDownloaded = songs.length > 0 && downloadedCount === songs.length;
  const downloading = album != null && bulkLabel === album.name;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Album" back />
      {error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : !album ? (
        <SkeletonDetail artSize={220} rows={6} />
      ) : (
      <FlatList
        data={songs}
        keyExtractor={(s) => s.id}
        ListHeaderComponent={
          <View style={styles.header}>
            {art ? (
              <Image source={{ uri: art }} style={styles.art} />
            ) : (
              <View style={[styles.art, styles.artPlaceholder]} />
            )}
            <Text style={styles.title}>{album.name}</Text>
            <Text style={styles.artist}>
              {album.artist}
              {album.year ? ` · ${album.year}` : ''}
            </Text>
            <Text style={styles.meta}>
              {songs.length} songs · {formatDuration(totalDuration)}
              {downloadedCount > 0 ? ` · ${downloadedCount} downloaded` : ''}
            </Text>
            <View style={styles.actions}>
              <Pressable
                style={styles.playAll}
                onPress={() => void playSongs(session, songs, 0, album.name)}>
                <Text style={styles.playAllText}>▶ Play album</Text>
              </Pressable>
              <Pressable
                style={[styles.downloadAll, (allDownloaded || downloading) && styles.disabled]}
                disabled={allDownloaded || downloading}
                onPress={() => void downloadMany(session, songs, album.name)}>
                <Text style={styles.downloadAllText}>
                  {allDownloaded
                    ? 'Downloaded'
                    : downloading
                      ? `Downloading ${Math.round(bulkProgress * 100)}%`
                      : 'Download album'}
                </Text>
              </Pressable>
            </View>
            {lastError ? <Text style={styles.downloadError}>{lastError}</Text> : null}
          </View>
        }
        renderItem={({ item, index }) => {
          const isActive = activeTrack?.id === item.id;
          return (
            <View style={styles.row}>
              <Pressable
                style={styles.rowMain}
                onPress={() => void playSongs(session, songs, index, album.name)}>
                <Text style={[styles.trackNo, isActive && styles.activeText]}>
                  {item.track ?? index + 1}
                </Text>
                <View style={styles.rowText}>
                  <Text
                    style={[styles.rowTitle, isActive && styles.activeText]}
                    numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.rowArtist} numberOfLines={1}>
                    {item.artist}
                  </Text>
                </View>
                <Text style={styles.duration}>{formatDuration(item.duration)}</Text>
              </Pressable>
              <DownloadButton song={item} />
            </View>
          );
        }}
      />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'transparent' },
  header: { alignItems: 'center', padding: 20, gap: 6 },
  art: { width: 220, height: 220, borderRadius: 12, backgroundColor: t.backgroundElement, marginBottom: 10 },
  artPlaceholder: {},
  title: { color: t.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  artist: { color: t.amber, fontSize: 16, textAlign: 'center' },
  meta: { color: t.textSecondary, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  playAll: { backgroundColor: t.amber, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 11 },
  playAllText: { color: t.onAccent, fontSize: 15, fontWeight: '700' },
  downloadAll: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: t.amberDim,
  },
  downloadAllText: { color: t.amber, fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.55 },
  downloadError: { color: t.danger, fontSize: 12, marginTop: 8, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  trackNo: { color: t.textFaint, fontSize: 14, width: 26, textAlign: 'right' },
  rowText: { flex: 1 },
  rowTitle: { color: t.text, fontSize: 15, fontWeight: '500' },
  rowArtist: { color: t.textSecondary, fontSize: 13, marginTop: 1 },
  duration: { color: t.textFaint, fontSize: 13 },
  activeText: { color: t.amber },
  error: { color: t.danger, fontSize: 15, textAlign: 'center' },
  hint: { color: t.textSecondary, fontSize: 14 },
});
