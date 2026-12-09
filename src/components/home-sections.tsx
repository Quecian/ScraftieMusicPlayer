import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';

import { ALBUM_ROW_GAP, AlbumCard, SongRow, albumRowCardWidth } from '@/components/library-ui';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { coverArtUrl, type Artist, type Session, type Song } from '@/lib/subsonic';
import { artistHasServerId, type SectionData } from '@/services/home-sections';
import { usePrefs } from '@/services/prefs';

/**
 * Home section building blocks (Symfonium-style rows, Midnight Vinyl
 * dress): every card carries the theme's subtle amber border
 * (theme.cardBorder), rows swipe horizontally, and the section title
 * is the door to the section's complete list on /section/[key].
 * Track sections are ALL paged carousels (his ruling, 2026-12-07:
 * "anything that has to do with tracks should be a carousel").
 */

const ROW_GAP = ALBUM_ROW_GAP;
export const SONGS_PER_PAGE = 5;

export function SectionHeader({ section }: { section: SectionData }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <Pressable
      style={styles.header}
      onPress={() =>
        router.push({ pathname: '/section/[key]', params: { key: section.key } })
      }>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {section.title}
      </Text>
      <ChevronRight size={19} color={theme.amber} />
    </Pressable>
  );
}

/**
 * Fixed row card width from the albumSize pref (shared math in
 * library-ui): 'large' ≈ 2.25 across, 'compact' the original
 * ~3 across — the same size for every card in the row, always.
 */
export function useCardWidth(): number {
  const { width } = useWindowDimensions();
  const { albumSize } = usePrefs();
  return albumRowCardWidth(width, albumSize);
}

export function AlbumSectionRow({
  session,
  section,
}: {
  session: Session;
  section: SectionData;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const cardWidth = useCardWidth();
  return (
    <FlatList
      horizontal
      data={section.albums}
      keyExtractor={(a) => a.id}
      renderItem={({ item }) => <AlbumCard session={session} album={item} width={cardWidth} />}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      contentContainerStyle={styles.rowContent}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth + ROW_GAP}
      decelerationRate="fast"
    />
  );
}

export function ArtistCircle({
  session,
  artist,
}: {
  session: Session;
  artist: Artist;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const art = coverArtUrl(session, artist.coverArt, 200);
  // A tap opens THIS artist's detail screen. Last-played entries
  // whose name matched nothing in the server index carry a
  // synthetic `name:` id — there is no detail page for them (and
  // no id may be faked), so those keep the old list behavior.
  const openArtist = () => {
    if (artistHasServerId(artist)) {
      router.push({ pathname: '/artist/[id]', params: { id: artist.id } });
    } else {
      router.push('/artists');
    }
  };
  return (
    <Pressable style={styles.artistCell} onPress={openArtist}>
      {art ? (
        <Image source={{ uri: art }} style={styles.artistArt} />
      ) : (
        <View style={[styles.artistArt, styles.artistFallback]}>
          <Text style={styles.artistText}>{artist.name.slice(0, 1).toUpperCase()}</Text>
        </View>
      )}
      <Text style={styles.artistName} numberOfLines={1}>
        {artist.name}
      </Text>
    </Pressable>
  );
}

export function ArtistSectionRow({
  session,
  section,
}: {
  session: Session;
  section: SectionData;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <FlatList
      horizontal
      data={section.artists}
      keyExtractor={(a) => a.id}
      renderItem={({ item }) => <ArtistCircle session={session} artist={item} />}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      contentContainerStyle={styles.rowContent}
      showsHorizontalScrollIndicator={false}
    />
  );
}

/**
 * THE track-section carousel — every track-kind Home section uses
 * this one implementation (Most Played was the prototype; his
 * ruling 2026-12-07 made it the rule). Pages of up to 5 SongRows,
 * wrapping infinitely via the standard clone pattern —
 * [last page, ...pages, first page] — with a silent, un-animated
 * jump when a clone settles, so swiping past either end lands on
 * the matching real page without a visible seam. Dots track the
 * logical page. Rows tap to play in the full section context; the
 * page owns the horizontal gesture, rows are never swipeable.
 * Five or fewer songs render as one static page — no list, no
 * dots, no clones.
 *
 * PAGING FIX (2026-12-07, from his screen recording): pages used to
 * be windowWidth - 24 wide while pagingEnabled snaps in whole
 * VIEWPORT widths, so every page settled 24dp further off than the
 * last and pages visibly bled into each other mid-swipe. Pages are
 * now exactly the viewport width (the 12dp Home inset lives INSIDE
 * the page as padding), so snap points, getItemLayout offsets, and
 * the clone-jump math all agree — one clean page per swipe.
 */
export function TrackCarousel({
  session,
  section,
}: {
  session: Session;
  section: SectionData;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = windowWidth;
  const songs = section.songs;
  const pages = useMemo(() => {
    const out: Song[][] = [];
    for (let i = 0; i < songs.length; i += SONGS_PER_PAGE) {
      out.push(songs.slice(i, i + SONGS_PER_PAGE));
    }
    return out;
  }, [songs]);
  const [page, setPage] = useState(0);
  const listRef = useRef<FlatList<Song[]>>(null);

  if (pages.length === 0) return null;

  const renderPage = (pageSongs: Song[], logicalPage: number) => (
    <View style={{ width: pageWidth, paddingHorizontal: 12 }}>
      {pageSongs.map((song, rowIndex) => (
        <SongRow
          key={song.id}
          session={session}
          song={song}
          queue={songs}
          index={logicalPage * SONGS_PER_PAGE + rowIndex}
          sourceLabel={section.title}
        />
      ))}
    </View>
  );

  if (pages.length === 1) return <View>{renderPage(pages[0], 0)}</View>;

  const data = [pages[pages.length - 1], ...pages, pages[0]];

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const raw = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    if (raw === 0) {
      // Settled on the leading clone of the last page — jump silently
      // to the real last page.
      listRef.current?.scrollToIndex({ index: pages.length, animated: false });
      setPage(pages.length - 1);
    } else if (raw === data.length - 1) {
      // Trailing clone of the first page — jump to the real first page.
      listRef.current?.scrollToIndex({ index: 1, animated: false });
      setPage(0);
    } else {
      setPage(raw - 1);
    }
  };

  return (
    <View>
      <FlatList
        ref={listRef}
        horizontal
        data={data}
        keyExtractor={(_, i) => `page-${i}`}
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={1}
        getItemLayout={(_, index) => ({
          length: pageWidth,
          offset: pageWidth * index,
          index,
        })}
        onMomentumScrollEnd={onMomentumScrollEnd}
        renderItem={({ item: pageSongs, index: dataIndex }) => {
          const logicalPage = (dataIndex - 1 + pages.length) % pages.length;
          return renderPage(pageSongs, logicalPage);
        }}
      />
      <View style={styles.dots}>
        {pages.map((_, i) => (
          <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 10,
  },
  headerTitle: { color: t.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  rowContent: { paddingHorizontal: 12 },
  gap: { width: ROW_GAP },
  artistCell: { width: 84, alignItems: 'center', flexShrink: 0 },
  artistArt: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: t.backgroundElement,
    borderWidth: 1,
    borderColor: t.cardBorder,
  },
  artistFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.backgroundSelected,
  },
  artistText: { color: t.amber, fontSize: 24, fontWeight: '700' },
  artistName: { color: t.text, fontSize: 12, fontWeight: '500', marginTop: 6, textAlign: 'center' },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 8,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.backgroundSelected },
  dotActive: { backgroundColor: t.amber },
});
