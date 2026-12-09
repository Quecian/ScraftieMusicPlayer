import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { EmptyState, ErrorState, LoadingState } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  formatDuration,
  getPlaylists,
  type Playlist,
  type Session,
} from '@/lib/subsonic';
import { useStore } from '@/store/use-store';

/** Playlists are the primary option in the drawer — this is the main list. */
export default function PlaylistsScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <Playlists session={session} />;
}

function Playlists({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPlaylists(await getPlaylists(session));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load playlists.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <ScreenHeader title="Playlists" back />
      {loading ? (
        <LoadingState label="Loading your playlists…" />
      ) : error ? (
        <ErrorState message={error} />
      ) : playlists.length === 0 ? (
        <EmptyState
          title="No playlists yet"
          body="Playlists you create in Navidrome will show up here."
        />
      ) : (
        <FlatList
          data={playlists}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const art = coverArtUrl(session, item.coverArt, 200);
            return (
              <Pressable
                style={styles.row}
                onPress={() =>
                  router.push({ pathname: '/playlist/[id]', params: { id: item.id } })
                }>
                {art ? (
                  <Image source={{ uri: art }} style={styles.art} />
                ) : (
                  <View style={[styles.art, styles.artFallback]}>
                    <Text style={styles.artGlyph}>≣</Text>
                  </View>
                )}
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {item.songCount != null ? `${item.songCount} songs` : ''}
                    {item.duration ? ` · ${formatDuration(item.duration)}` : ''}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  list: { paddingHorizontal: 12, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  art: { width: 52, height: 52, borderRadius: 8, backgroundColor: t.backgroundElement },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  artGlyph: { color: t.amber, fontSize: 20 },
  rowText: { flex: 1 },
  name: { color: t.text, fontSize: 16, fontWeight: '600' },
  sub: { color: t.textSecondary, fontSize: 13, marginTop: 2 },
});
