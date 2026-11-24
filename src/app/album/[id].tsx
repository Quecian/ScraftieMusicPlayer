import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useActiveTrack } from 'react-native-track-player';

import {
  coverArtUrl,
  formatDuration,
  getAlbum,
  type Album,
  type Song,
} from '@/lib/subsonic';
import { playSongs } from '@/services/playback';
import { useStore } from '@/store/use-store';

export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useStore((s) => s.session);
  const activeTrack = useActiveTrack();
  const [album, setAlbum] = useState<Album | null>(null);
  const [songs, setSongs] = useState<Song[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  if (!session) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>Log in from the library screen first.</Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }
  if (!album) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#fff" size="large" />
      </View>
    );
  }

  const art = coverArtUrl(session, album.coverArt, 600);
  const totalDuration = songs.reduce((sum, s) => sum + (s.duration ?? 0), 0);

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: album.name }} />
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
            </Text>
            <Pressable style={styles.playAll} onPress={() => playSongs(session, songs, 0)}>
              <Text style={styles.playAllText}>▶ Play album</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item, index }) => {
          const isActive = activeTrack?.id === item.id;
          return (
            <Pressable
              style={styles.row}
              onPress={() => playSongs(session, songs, index)}>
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
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { alignItems: 'center', padding: 20, gap: 6 },
  art: { width: 220, height: 220, borderRadius: 12, backgroundColor: '#222', marginBottom: 10 },
  artPlaceholder: {},
  title: { color: '#fff', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  artist: { color: '#bbb', fontSize: 16, textAlign: 'center' },
  meta: { color: '#777', fontSize: 13 },
  playAll: {
    backgroundColor: '#208aef',
    borderRadius: 999,
    paddingHorizontal: 26,
    paddingVertical: 12,
    marginTop: 12,
  },
  playAllText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  trackNo: { color: '#777', fontSize: 14, width: 26, textAlign: 'right' },
  rowText: { flex: 1 },
  rowTitle: { color: '#fff', fontSize: 15, fontWeight: '500' },
  rowArtist: { color: '#888', fontSize: 13, marginTop: 1 },
  duration: { color: '#777', fontSize: 13 },
  activeText: { color: '#208aef' },
  error: { color: '#ff7b72', fontSize: 15, textAlign: 'center' },
  hint: { color: '#888', fontSize: 14 },
});
