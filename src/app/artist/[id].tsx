import { useEffect, useState, useMemo } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { ALBUM_GRID_METRICS, AlbumCard, SongRow } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import { SkeletonDetail } from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  coverArtUrl,
  getAlbum,
  getArtist,
  getArtistInfoImageUrl,
  getTopSongs,
  type Album,
  type Artist,
  type Session,
  type Song,
} from '@/lib/subsonic';
import { usePrefs } from '@/services/prefs';
import { useStore } from '@/store/use-store';

/**
 * Artist detail — the screen every artist tap in the app was
 * always supposed to land on. Until now there was no artist
 * route at all: search results, Home artist circles, and section
 * lists all dumped the user on /artists (the full list), a
 * placeholder shortcut from the original build. Mirrors the
 * album detail screen's structure: header (image, name, counts),
 * a Top Songs section, then the artist's albums as the standard
 * 2-column AlbumCard grid (a grid, not the Artists screen's
 * horizontal row — his library has 16- and 39-album artists,
 * and a grid is how a full catalog stays browsable).
 *
 * Top songs resolution order: (1) the server's own getTopSongs;
 * (2) if that errors or comes back empty, songs gathered from
 * the artist's albums ranked by the playCount Navidrome carries
 * on its song payloads; (3) if no play counts exist anywhere,
 * the first track of each of the most recent albums. When no
 * songs can be derived at all, the section is hidden outright.
 */

const TOP_SONG_COUNT = 5;

function sortTracks(songs: Song[]): Song[] {
  return [...songs].sort((a, b) => {
    const disc = (a.discNumber ?? 1) - (b.discNumber ?? 1);
    if (disc !== 0) return disc;
    return (a.track ?? 0) - (b.track ?? 0);
  });
}

async function loadTopSongs(
  session: Session,
  artist: Artist,
  albums: Album[],
): Promise<Song[]> {
  // (1) The server's chart for this artist.
  try {
    const top = await getTopSongs(session, artist.name, TOP_SONG_COUNT);
    if (top.length > 0) return top.slice(0, TOP_SONG_COUNT);
  } catch {
    // No chart data for this artist — derive it locally below.
  }
  if (albums.length === 0) return [];

  // Gather the artist's songs once (parallel getAlbum calls — the
  // same pattern Home's continue-albums derivation uses).
  const perAlbum = await Promise.all(
    albums.map((album) =>
      getAlbum(session, album.id)
        .then((r) => sortTracks(r.songs))
        .catch(() => [] as Song[]),
    ),
  );
  const all = perAlbum.flat();
  if (all.length === 0) return [];

  // (2) Navidrome song payloads carry play counts — rank by them.
  if (all.some((s) => s.playCount != null)) {
    return [...all]
      .sort((a, b) => (b.playCount ?? 0) - (a.playCount ?? 0))
      .slice(0, TOP_SONG_COUNT);
  }

  // (3) First track of each of the most recent albums (year desc,
  // server order breaks ties); if the artist has fewer albums
  // than the target, fill from the newest album's remaining tracks.
  const byRecency = albums
    .map((album, i) => ({ album, songs: perAlbum[i] }))
    .sort((a, b) => (b.album.year ?? 0) - (a.album.year ?? 0));
  const picks: Song[] = [];
  for (const { songs } of byRecency) {
    if (songs[0]) picks.push(songs[0]);
    if (picks.length >= TOP_SONG_COUNT) break;
  }
  if (picks.length < TOP_SONG_COUNT && byRecency.length > 0) {
    for (const song of byRecency[0].songs.slice(1)) {
      picks.push(song);
      if (picks.length >= TOP_SONG_COUNT) break;
    }
  }
  return picks.slice(0, TOP_SONG_COUNT);
}

export default function ArtistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useStore((s) => s.session);
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const grid = ALBUM_GRID_METRICS[usePrefs().albumSize];
  const [artist, setArtist] = useState<Artist | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [topSongs, setTopSongs] = useState<Song[]>([]);
  const [infoImage, setInfoImage] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || !id) return;
    let live = true;
    (async () => {
      try {
        const detail = await getArtist(session, id);
        if (!live) return;
        setArtist(detail.artist);
        setAlbums(detail.albums);
        // The header paints with the albums; the artist image
        // fallback and the top songs resolve behind it.
        if (!detail.artist.coverArt) {
          const url = await getArtistInfoImageUrl(session, id);
          if (live && url) setInfoImage(url);
        }
        const top = await loadTopSongs(session, detail.artist, detail.albums);
        if (live) setTopSongs(top);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Could not load this artist.');
      }
    })();
    return () => {
      live = false;
    };
  }, [session, id]);

  // One opaque root across every state (navigation pass,
  // 2026-12-08): container and header stay mounted; the body
  // swaps between the skeleton (round cover block + lines), the
  // error, and the loaded list. The old shape returned three
  // different bare roots for those states.
  if (!session) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Artist" back />
        <View style={styles.center}>
          <Text style={styles.hint}>Log in from the library screen first.</Text>
        </View>
      </View>
    );
  }

  const art = artist ? (coverArtUrl(session, artist.coverArt, 600) ?? infoImage) : undefined;
  const songCount = !artist
    ? undefined
    : (artist.songCount ??
      (albums.length > 0 && albums.every((a) => a.songCount != null)
        ? albums.reduce((sum, a) => sum + (a.songCount ?? 0), 0)
        : undefined));
  const metaParts = !artist
    ? []
    : [
        `${albums.length} ${albums.length === 1 ? 'album' : 'albums'}`,
        ...(songCount != null ? [`${songCount} songs`] : []),
      ];

  return (
    <View style={styles.container}>
      <ScreenHeader title="Artist" back />
      {error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : !artist ? (
        <SkeletonDetail artSize={200} round rows={5} />
      ) : (
      <FlatList
        data={albums}
        keyExtractor={(a) => a.id}
        numColumns={2}
        columnWrapperStyle={{ gap: grid.gap }}
        contentContainerStyle={{ padding: grid.padding, gap: grid.gap }}
        renderItem={({ item }) => <AlbumCard session={session} album={item} />}
        ListEmptyComponent={
          <Text style={styles.emptyAlbums}>No albums found for this artist.</Text>
        }
        ListHeaderComponent={
          <View>
            <View style={styles.header}>
              {art ? (
                <Image source={{ uri: art }} style={styles.art} />
              ) : (
                <View style={[styles.art, styles.artFallback]}>
                  <Text style={styles.artLetter}>{artist.name.slice(0, 1).toUpperCase()}</Text>
                </View>
              )}
              <Text style={styles.name}>{artist.name}</Text>
              <Text style={styles.meta}>{metaParts.join(' · ')}</Text>
            </View>
            {topSongs.length > 0 ? (
              <View style={styles.topSongs}>
                <Text style={styles.sectionTitle}>Top songs</Text>
                {topSongs.map((song, index) => (
                  <SongRow
                    key={song.id}
                    session={session}
                    song={song}
                    queue={topSongs}
                    index={index}
                    sourceLabel={`${artist.name} — top songs`}
                  />
                ))}
              </View>
            ) : null}
            {albums.length > 0 ? <Text style={styles.sectionTitle}>Albums</Text> : null}
          </View>
        }
      />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'transparent',
  },
  header: { alignItems: 'center', padding: 20, gap: 6 },
  art: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: t.backgroundElement,
    borderWidth: 1,
    borderColor: t.cardBorder,
    marginBottom: 10,
  },
  artFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.backgroundSelected,
  },
  artLetter: { color: t.amber, fontSize: 76, fontWeight: '700' },
  name: { color: t.text, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  meta: { color: t.textSecondary, fontSize: 14 },
  topSongs: { paddingBottom: 6 },
  sectionTitle: {
    color: t.amber,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  emptyAlbums: {
    color: t.textFaint,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 18,
  },
  error: { color: t.danger, fontSize: 15, textAlign: 'center' },
  hint: { color: t.textSecondary, fontSize: 14 },
});
