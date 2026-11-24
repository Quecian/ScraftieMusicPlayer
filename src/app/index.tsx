import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';

import { ConnectForm } from '@/components/connect-form';
import {
  clearSession,
  coverArtUrl,
  formatDuration,
  getAlbumList,
  search,
  type Album,
  type SearchResults,
  type Session,
} from '@/lib/subsonic';
import { playSong } from '@/services/playback';
import { useStore } from '@/store/use-store';

type ListMode = 'newest' | 'alphabeticalByName' | 'random';

export default function LibraryScreen() {
  const session = useStore((s) => s.session);
  const restoring = useStore((s) => s.restoring);

  if (restoring) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#fff" size="large" />
      </View>
    );
  }
  if (!session) return <ConnectForm />;
  return <Library session={session} />;
}

function Library({ session }: { session: Session }) {
  const setSession = useStore((s) => s.setSession);
  const [mode, setMode] = useState<ListMode>('newest');
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  const loadAlbums = useCallback(async () => {
    setError(null);
    try {
      setAlbums(await getAlbumList(session, mode, 60));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your library.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, mode]);

  useEffect(() => {
    setLoading(true);
    loadAlbums();
  }, [loadAlbums]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        setResults(await search(session, q));
      } catch {
        setResults({ albums: [], songs: [], artists: [] });
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, session]);

  async function onLogout() {
    await clearSession();
    setSession(null);
  }

  const searchingActive = query.trim().length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search albums, songs, artists"
          placeholderTextColor="#777"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Pressable onPress={onLogout} hitSlop={10} style={styles.logout}>
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </View>

      {searchingActive ? (
        <SearchView session={session} results={results} searching={searching} />
      ) : (
        <>
          <View style={styles.modeRow}>
            {(
              [
                ['newest', 'Newest'],
                ['alphabeticalByName', 'A–Z'],
                ['random', 'Random'],
              ] as [ListMode, string][]
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setMode(value)}
                style={[styles.chip, mode === value && styles.chipActive]}>
                <Text style={[styles.chipText, mode === value && styles.chipTextActive]}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color="#fff" size="large" />
            </View>
          ) : error ? (
            <View style={styles.center}>
              <Text style={styles.error}>{error}</Text>
              <Text style={styles.hint}>Pull down on the album list to retry.</Text>
            </View>
          ) : (
            <FlatList
              data={albums}
              keyExtractor={(a) => a.id}
              numColumns={2}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridContent}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => {
                    setRefreshing(true);
                    loadAlbums();
                  }}
                  tintColor="#fff"
                />
              }
              renderItem={({ item }) => <AlbumCard session={session} album={item} />}
            />
          )}
        </>
      )}
    </View>
  );
}

function AlbumCard({ session, album }: { session: Session; album: Album }) {
  const art = coverArtUrl(session, album.coverArt, 300);
  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push({ pathname: '/album/[id]', params: { id: album.id } })}>
      {art ? (
        <Image source={{ uri: art }} style={styles.cardArt} />
      ) : (
        <View style={[styles.cardArt, styles.cardArtPlaceholder]} />
      )}
      <Text style={styles.cardTitle} numberOfLines={1}>
        {album.name}
      </Text>
      <Text style={styles.cardArtist} numberOfLines={1}>
        {album.artist}
        {album.year ? ` · ${album.year}` : ''}
      </Text>
    </Pressable>
  );
}

function SearchView({
  session,
  results,
  searching,
}: {
  session: Session;
  results: SearchResults | null;
  searching: boolean;
}) {
  if (searching || !results) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }
  const empty =
    results.albums.length === 0 && results.songs.length === 0 && results.artists.length === 0;
  if (empty) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>No matches on your server.</Text>
      </View>
    );
  }
  type Row =
    | { kind: 'album'; album: Album }
    | { kind: 'song'; song: SearchResults['songs'][number] };
  const rows: Row[] = [
    ...results.albums.map((a): Row => ({ kind: 'album', album: a })),
    ...results.songs.map((s): Row => ({ kind: 'song', song: s })),
  ];
  return (
    <FlatList
      data={rows}
      keyExtractor={(item, idx) =>
        item.kind === 'album' ? `album-${item.album.id}` : `song-${item.song.id}-${idx}`
      }
      contentContainerStyle={styles.listContent}
      renderItem={({ item }) => {
        if (item.kind === 'album') {
          const art = coverArtUrl(session, item.album.coverArt, 200);
          return (
            <Pressable
              style={styles.listRow}
              onPress={() =>
                router.push({ pathname: '/album/[id]', params: { id: item.album.id } })
              }>
              {art ? (
                <Image source={{ uri: art }} style={styles.listArt} />
              ) : (
                <View style={[styles.listArt, styles.cardArtPlaceholder]} />
              )}
              <View style={styles.listText}>
                <Text style={styles.listTitle} numberOfLines={1}>
                  {item.album.name}
                </Text>
                <Text style={styles.listSub} numberOfLines={1}>
                  Album · {item.album.artist}
                </Text>
              </View>
            </Pressable>
          );
        }
        const song = item.song;
        return (
          <Pressable style={styles.listRow} onPress={() => playSong(session, song)}>
            <View style={[styles.listArt, styles.cardArtPlaceholder]}>
              <Text style={styles.playGlyph}>▶</Text>
            </View>
            <View style={styles.listText}>
              <Text style={styles.listTitle} numberOfLines={1}>
                {song.title}
              </Text>
              <Text style={styles.listSub} numberOfLines={1}>
                Song · {song.artist} — {song.album}
              </Text>
            </View>
            <Text style={styles.duration}>{formatDuration(song.duration)}</Text>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  searchInput: {
    flex: 1,
    backgroundColor: '#1e1e1e',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#2c2c2c',
  },
  logout: { paddingVertical: 6 },
  logoutText: { color: '#8ab8ff', fontSize: 14, fontWeight: '600' },
  modeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#222',
    borderWidth: 1,
    borderColor: '#333',
  },
  chipActive: { backgroundColor: '#208aef', borderColor: '#208aef' },
  chipText: { color: '#bbb', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  gridRow: { gap: 12 },
  gridContent: { padding: 12, gap: 12 },
  card: { flex: 1, maxWidth: '48.5%' },
  cardArt: { width: '100%', aspectRatio: 1, borderRadius: 10, backgroundColor: '#222' },
  cardArtPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#fff', fontSize: 14, fontWeight: '600', marginTop: 8 },
  cardArtist: { color: '#999', fontSize: 12, marginTop: 2 },
  listContent: { paddingHorizontal: 12, paddingBottom: 12 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  listArt: { width: 48, height: 48, borderRadius: 6, backgroundColor: '#222' },
  listText: { flex: 1 },
  listTitle: { color: '#fff', fontSize: 15, fontWeight: '500' },
  listSub: { color: '#999', fontSize: 13, marginTop: 2 },
  duration: { color: '#888', fontSize: 13 },
  playGlyph: { color: '#fff', fontSize: 16 },
  error: { color: '#ff7b72', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  hint: { color: '#888', fontSize: 14, textAlign: 'center' },
});
