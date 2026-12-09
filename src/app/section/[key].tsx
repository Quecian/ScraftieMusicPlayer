import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  ALBUM_GRID_METRICS,
  AlbumCard,
  EmptyState,
  LoadingState,
  SongRow,
} from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { coverArtUrl, type Artist, type Session } from '@/lib/subsonic';
import {
  artistHasServerId,
  isSectionKey,
  loadSection,
  SECTION_KINDS,
  SECTION_TITLES,
  type SectionData,
} from '@/services/home-sections';
import { usePrefs } from '@/services/prefs';
import { useStore } from '@/store/use-store';

/**
 * The complete list behind a Home section title (the Home rows show
 * the top 20; this is everything the source has). Albums render as
 * the standard 2-column AlbumCard grid — ordered album lists are
 * paged to the end of the library by loadSection, no fetch-size cap
 * — tracks as full SongRow lists playing in list context, and
 * artists as full-width rows like the Artists screen; an artist
 * tap opens that artist's detail screen (/artist/[id]), except
 * name-only last-played entries, which have no server id and keep
 * the old list behavior.
 */
export default function SectionScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { key } = useLocalSearchParams<{ key: string }>();
  const session = useStore((s) => s.session);
  // Album grid spacing follows the albumSize pref, same as the
  // Albums screen (large = bigger art, compact = original spacing).
  const grid = ALBUM_GRID_METRICS[usePrefs().albumSize];
  const [data, setData] = useState<SectionData | null>(null);

  const load = useCallback(async () => {
    if (!session || !isSectionKey(key)) return;
    setData(await loadSection(session, key, true));
  }, [session, key]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isSectionKey(key)) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Section" back />
        <EmptyState title="Unknown section" body="This list doesn't exist." />
      </View>
    );
  }
  const title = SECTION_TITLES[key];
  if (!session) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={title} back />
        <EmptyState title="Not connected" body="Log in from the library first." />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title={title} back />
      {data == null ? (
        <LoadingState
          variant={
            SECTION_KINDS[key] === 'albums'
              ? 'grid'
              : SECTION_KINDS[key] === 'artists'
                ? 'rows'
                : 'songs'
          }
        />
      ) : data.kind === 'albums' ? (
        data.albums.length === 0 ? (
          <EmptyState title="Nothing here yet" body="This list is empty right now." />
        ) : (
          <FlatList
            data={data.albums}
            keyExtractor={(a) => a.id}
            numColumns={2}
            columnWrapperStyle={{ gap: grid.gap }}
            contentContainerStyle={{ padding: grid.padding, gap: grid.gap }}
            renderItem={({ item }) => <AlbumCard session={session} album={item} />}
          />
        )
      ) : data.kind === 'artists' ? (
        data.artists.length === 0 ? (
          <EmptyState title="Nothing here yet" body="This list is empty right now." />
        ) : (
          <FlatList
            data={data.artists}
            keyExtractor={(a) => a.id}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => <ArtistRow session={session} artist={item} />}
          />
        )
      ) : data.songs.length === 0 ? (
        <EmptyState title="Nothing here yet" body="This list is empty right now." />
      ) : (
        <FlatList
          data={data.songs}
          keyExtractor={(s) => s.id}
          renderItem={({ item, index }) => (
            <SongRow
              session={session}
              song={item}
              queue={data.songs}
              index={index}
              sourceLabel={title}
            />
          )}
        />
      )}
    </View>
  );
}

function ArtistRow({ session, artist }: { session: Session; artist: Artist }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const art = coverArtUrl(session, artist.coverArt, 200);
  // Detail route when the entry has a real server id; name-only
  // last-played entries (`name:` ids) keep the old list behavior.
  const openArtist = () => {
    if (artistHasServerId(artist)) {
      router.push({ pathname: '/artist/[id]', params: { id: artist.id } });
    } else {
      router.push('/artists');
    }
  };
  return (
    <Pressable style={styles.artistRow} onPress={openArtist}>
      {art ? (
        <Image source={{ uri: art }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback]}>
          <Text style={styles.avatarText}>{artist.name.slice(0, 1).toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.artistTextWrap}>
        <Text style={styles.artistName} numberOfLines={1}>
          {artist.name}
        </Text>
        <Text style={styles.artistSub}>
          {artist.albumCount != null ? `${artist.albumCount} albums` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  listContent: { paddingHorizontal: 8, paddingBottom: 16 },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: t.backgroundElement },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.backgroundSelected,
  },
  avatarText: { color: t.amber, fontSize: 17, fontWeight: '700' },
  artistTextWrap: { flex: 1 },
  artistName: { color: t.text, fontSize: 16, fontWeight: '500' },
  artistSub: { color: t.textSecondary, fontSize: 13, marginTop: 1 },
});
