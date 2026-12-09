import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';

import {
  AlbumCard,
  EmptyState,
  ErrorState,
  LoadingState,
  albumRowCardWidth,
} from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  getArtistAlbums,
  getArtists,
  type Album,
  type Artist,
  type Session,
} from '@/lib/subsonic';
import { usePrefs } from '@/services/prefs';
import { useStore } from '@/store/use-store';

const ALBUM_GAP = 12;

export default function ArtistsScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <Artists session={session} />;
}

function Artists({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [albumsByArtist, setAlbumsByArtist] = useState<Record<string, Album[]>>({});

  // Expanded-artist albums live in a horizontal swipe row of FIXED-width
  // cards — the same size for 1 album or 39. AlbumCard's default style
  // is flex-sized by the 2-column library grid; dropping it into a
  // wrapping row divided the row width by the album count and crushed
  // every card. Width comes from the shared albumSize math (library-ui):
  // 'large' ≈ 2.25 across, 'compact' the original ~3 across. This row's
  // content padding is 8 per side, not Home's 12.
  const { width: windowWidth } = useWindowDimensions();
  const { albumSize } = usePrefs();
  const cardWidth = albumRowCardWidth(windowWidth, albumSize, 8);

  const load = useCallback(async () => {
    try {
      setArtists(await getArtists(session));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load artists.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(artist: Artist) {
    if (expandedId === artist.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(artist.id);
    if (!albumsByArtist[artist.id]) {
      try {
        const albums = await getArtistAlbums(session, artist.id);
        setAlbumsByArtist((prev) => ({ ...prev, [artist.id]: albums }));
      } catch {
        setAlbumsByArtist((prev) => ({ ...prev, [artist.id]: [] }));
      }
    }
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Artists" back />
      {loading ? (
        <LoadingState label="Loading artists from your server…" />
      ) : error ? (
        <ErrorState message={error} />
      ) : artists.length === 0 ? (
        <EmptyState title="No artists found" body="Your server returned an empty artist index." />
      ) : (
        <FlatList
          data={artists}
          keyExtractor={(a) => a.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const expanded = expandedId === item.id;
            const albums = albumsByArtist[item.id];
            const art = coverArtUrl(session, item.coverArt, 200);
            return (
              <View>
                <View style={styles.row}>
                  {/* Row body opens the artist's detail screen; the
                      chevron alone owns expand/collapse (the two
                      used to be one Pressable, so there was no way
                      to visit an artist without expanding them). */}
                  <Pressable
                    style={styles.rowMain}
                    onPress={() =>
                      router.push({ pathname: '/artist/[id]', params: { id: item.id } })
                    }>
                    {art ? (
                      <Image source={{ uri: art }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarText}>{item.name.slice(0, 1).toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={styles.rowText}>
                      <Text style={styles.name} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.sub}>
                        {item.albumCount != null ? `${item.albumCount} albums` : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.chevronButton}
                    hitSlop={8}
                    onPress={() => void toggle(item)}>
                    <Text style={styles.chevron}>{expanded ? '▾' : '▸'}</Text>
                  </Pressable>
                </View>
                {expanded ? (
                  albums == null ? (
                    <Text style={styles.loadingAlbums}>Loading albums…</Text>
                  ) : albums.length === 0 ? (
                    <Text style={styles.loadingAlbums}>No albums found for this artist.</Text>
                  ) : (
                    <FlatList
                      horizontal
                      data={albums}
                      keyExtractor={(album) => album.id}
                      renderItem={({ item: album }) => (
                        <AlbumCard session={session} album={album} width={cardWidth} />
                      )}
                      ItemSeparatorComponent={() => <View style={styles.albumGap} />}
                      contentContainerStyle={styles.albumRow}
                      showsHorizontalScrollIndicator={false}
                      snapToInterval={cardWidth + ALBUM_GAP}
                      decelerationRate="fast"
                    />
                  )
                ) : null}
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
  list: { paddingHorizontal: 8, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 9 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  chevronButton: { paddingVertical: 6 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: t.backgroundElement },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: t.backgroundSelected },
  avatarText: { color: t.amber, fontSize: 17, fontWeight: '700' },
  rowText: { flex: 1 },
  name: { color: t.text, fontSize: 16, fontWeight: '500' },
  sub: { color: t.textSecondary, fontSize: 13, marginTop: 1 },
  chevron: { color: t.amber, fontSize: 16, paddingHorizontal: 6, textAlign: 'center' },
  loadingAlbums: { color: t.textFaint, fontSize: 13, paddingHorizontal: 16, paddingBottom: 10 },
  albumRow: { paddingHorizontal: 8, paddingBottom: 12 },
  albumGap: { width: ALBUM_GAP },
});
