import { useEffect, useState, useMemo } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Search } from 'lucide-react-native';

import { EmptyState, SongRow } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import { SkeletonRows } from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  search,
  type Album,
  type Artist,
  type SearchResults,
  type Session,
  type Song,
} from '@/lib/subsonic';
import { useStore } from '@/store/use-store';

/**
 * Dedicated search screen. Home's search bar is a button that lands
 * here; this screen owns the actual search box (autofocused) and
 * shows everything on the server matching the query, grouped:
 * Artists, Albums, Songs.
 */
export default function SearchScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <SearchBody session={session} />;
}

type Row =
  | { kind: 'header'; title: string }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'album'; album: Album }
  | { kind: 'song'; song: Song; index: number };

function SearchBody({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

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

  const rows: Row[] = [];
  if (results) {
    if (results.artists.length > 0) {
      rows.push({ kind: 'header', title: 'Artists' });
      for (const artist of results.artists) rows.push({ kind: 'artist', artist });
    }
    if (results.albums.length > 0) {
      rows.push({ kind: 'header', title: 'Albums' });
      for (const album of results.albums) rows.push({ kind: 'album', album });
    }
    if (results.songs.length > 0) {
      rows.push({ kind: 'header', title: 'Songs' });
      results.songs.forEach((song, index) => rows.push({ kind: 'song', song, index }));
    }
  }
  const noMatches =
    results != null &&
    results.artists.length === 0 &&
    results.albums.length === 0 &&
    results.songs.length === 0;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Search" back />
      <View style={styles.searchRow}>
        <Search size={18} color={theme.textFaint} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search albums, songs, artists"
          placeholderTextColor={theme.textFaint}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      {query.trim().length === 0 ? (
        <View style={styles.center}>
          <Search size={34} color={theme.amberDim} />
          <Text style={styles.emptyTitle}>Search your library</Text>
          <Text style={styles.hint}>
            Everything on your server — artists, albums, and songs — in one place.
          </Text>
        </View>
      ) : searching || !results ? (
        // Skeleton rows while the query is in flight (navigation
        // pass, 2026-12-08) — the grouped results are row-shaped,
        // so the skeleton is too. Was a bare centered spinner.
        <SkeletonRows avatar="square" avatarSize={48} />
      ) : noMatches ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No matches</Text>
          <Text style={styles.hint}>Nothing on your server matches “{query.trim()}”.</Text>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item, idx) => {
            switch (item.kind) {
              case 'header':
                return `header-${item.title}`;
              case 'artist':
                return `artist-${item.artist.id}`;
              case 'album':
                return `album-${item.album.id}`;
              case 'song':
                return `song-${item.song.id}-${idx}`;
            }
          }}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            switch (item.kind) {
              case 'header':
                return <Text style={styles.sectionHeader}>{item.title}</Text>;
              case 'artist':
                return <ArtistResultRow session={session} artist={item.artist} />;
              case 'album':
                return <AlbumResultRow session={session} album={item.album} />;
              case 'song':
                return (
                  <SongRow
                    session={session}
                    song={item.song}
                    queue={results.songs}
                    index={item.index}
                    sourceLabel="Search"
                  />
                );
            }
          }}
        />
      )}
    </View>
  );
}

function ArtistResultRow({ session, artist }: { session: Session; artist: Artist }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const art = coverArtUrl(session, artist.coverArt, 200);
  return (
    <Pressable
      style={styles.resultRow}
      onPress={() => router.push({ pathname: '/artist/[id]', params: { id: artist.id } })}>
      {art ? (
        <Image source={{ uri: art }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarText}>{artist.name.slice(0, 1).toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.resultText}>
        <Text style={styles.resultTitle} numberOfLines={1}>
          {artist.name}
        </Text>
        <Text style={styles.resultSub} numberOfLines={1}>
          Artist{artist.albumCount != null ? ` · ${artist.albumCount} albums` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function AlbumResultRow({ session, album }: { session: Session; album: Album }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const art = coverArtUrl(session, album.coverArt, 200);
  return (
    <Pressable
      style={styles.resultRow}
      onPress={() => router.push({ pathname: '/album/[id]', params: { id: album.id } })}>
      {art ? (
        <Image source={{ uri: art }} style={styles.resultArt} />
      ) : (
        <View style={[styles.resultArt, styles.placeholder]} />
      )}
      <View style={styles.resultText}>
        <Text style={styles.resultTitle} numberOfLines={1}>
          {album.name}
        </Text>
        <Text style={styles.resultSub} numberOfLines={1}>
          Album · {album.artist}
        </Text>
      </View>
    </Pressable>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: t.backgroundElement,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: t.border,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, color: t.text, paddingVertical: 11, fontSize: 15 },
  listContent: { paddingBottom: 16 },
  sectionHeader: {
    color: t.amber,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  resultArt: { width: 48, height: 48, borderRadius: 6, backgroundColor: t.backgroundElement },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: t.backgroundElement },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.backgroundSelected,
  },
  avatarText: { color: t.amber, fontSize: 18, fontWeight: '700' },
  placeholder: {},
  resultText: { flex: 1 },
  resultTitle: { color: t.text, fontSize: 15, fontWeight: '500' },
  resultSub: { color: t.textSecondary, fontSize: 13, marginTop: 2 },
  emptyTitle: { color: t.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  hint: { color: t.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
