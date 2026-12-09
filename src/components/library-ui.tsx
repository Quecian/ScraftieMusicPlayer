import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useActiveTrack } from 'react-native-track-player';

import { DownloadButton } from '@/components/download-button';
import {
  SkeletonDetail,
  SkeletonGrid,
  SkeletonRows,
} from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { coverArtUrl, formatDuration, type Album, type Session, type Song } from '@/lib/subsonic';
import { playSongs } from '@/services/playback';
import { usePrefs, type AlbumSize } from '@/services/prefs';

/**
 * Album sizing (his ruling, 2026-12-07): cards were too small and
 * congested for large fingers, so 'large' (the default) bumps every
 * AlbumCard surface; the Settings screen's albumSize pref can drop
 * back to 'compact', which is exactly the pre-batch sizing. These
 * helpers are the ONE place the numbers live — Home rows, Artists
 * rows, and the 2-column grids all derive from them.
 */

/** Gap between album cards in a horizontal row. */
export const ALBUM_ROW_GAP = 12;

/**
 * Fixed width for an album card in a horizontal row.
 * compact: the original ~3-across (next card peeking).
 * large: ~2.25 across — two full cards + a quarter of the next —
 * inside the row's padded content width.
 */
export function albumRowCardWidth(windowWidth: number, size: AlbumSize, rowPadding = 12): number {
  if (size === 'compact') return Math.max(84, Math.floor(windowWidth / 3) - 24);
  const contentWidth = windowWidth - rowPadding * 2;
  return Math.max(84, Math.floor((contentWidth - 2 * ALBUM_ROW_GAP) / 2.25));
}

/**
 * 2-column grid spacing per size. Column count never changes;
 * large just gives the art more of the screen by shrinking the
 * page padding and the gutters a few dp each.
 */
export const ALBUM_GRID_METRICS: Record<AlbumSize, { padding: number; gap: number }> = {
  large: { padding: 8, gap: 8 },
  compact: { padding: 12, gap: 12 },
};

/**
 * Loading state (navigation pass, 2026-12-08): a SKELETON, not a
 * spinner. The old spinner-on-nothing arrived after the merge
 * window and told him nothing about what was coming; the skeleton
 * paints the coming layout's shape on the first frame, inside the
 * screen's opaque root. `label` is still accepted from the old
 * call sites' copy but no longer rendered — the blocks are the
 * message now. Variants match the screen's real layout: 'grid'
 * for the album grids, 'rows' for the row lists (avatar shape and
 * size follow the list), 'detail' for the cover-first screens,
 * 'songs' for bare song-row lists.
 */
export function LoadingState({
  variant = 'rows',
}: {
  label?: string;
  variant?: 'grid' | 'rows' | 'detail' | 'songs';
}) {
  if (variant === 'grid') return <SkeletonGrid />;
  if (variant === 'detail') return <SkeletonDetail />;
  if (variant === 'songs') return <SkeletonRows avatar="none" />;
  return <SkeletonRows />;
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.center}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.hint}>{body}</Text> : null}
    </View>
  );
}

export function ErrorState({ message }: { message: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.center}>
      <Text style={styles.error}>{message}</Text>
    </View>
  );
}

export function AlbumCard({
  session,
  album,
  width,
}: {
  session: Session;
  album: Album;
  /**
   * Fixed card width. The default style (flex: 1, maxWidth 48.5%) is sized by
   * the 2-column library grid; pass a width anywhere a card sits in a
   * horizontal row so its size never depends on how many siblings it has.
   */
  width?: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { albumSize } = usePrefs();
  const art = coverArtUrl(session, album.coverArt, 300);
  return (
    <Pressable
      style={width != null ? { width, flexShrink: 0 } : styles.card}
      onPress={() => router.push({ pathname: '/album/[id]', params: { id: album.id } })}>
      {art ? (
        <Image source={{ uri: art }} style={styles.cardArt} />
      ) : (
        <View style={[styles.cardArt, styles.placeholder]} />
      )}
      <Text
        style={[styles.cardTitle, albumSize === 'large' && styles.cardTitleLarge]}
        numberOfLines={1}>
        {album.name}
      </Text>
      <Text
        style={[styles.cardArtist, albumSize === 'large' && styles.cardArtistLarge]}
        numberOfLines={1}>
        {album.artist}
        {album.year ? ` · ${album.year}` : ''}
      </Text>
    </Pressable>
  );
}

interface SongRowProps {
  session: Session;
  song: Song;
  queue: Song[];
  index: number;
  sourceLabel: string;
  showDownload?: boolean;
}

/** A tappable song row that plays its whole list as the queue. */
export function SongRow({ session, song, queue, index, sourceLabel, showDownload = true }: SongRowProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const activeTrack = useActiveTrack();
  const isActive = activeTrack?.id === song.id;
  return (
    <View style={styles.row}>
      <Pressable
        style={styles.rowMain}
        onPress={() => void playSongs(session, queue, index, sourceLabel)}>
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, isActive && styles.activeText]} numberOfLines={1}>
            {song.title}
          </Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {song.artist} — {song.album}
          </Text>
        </View>
        <Text style={styles.duration}>{formatDuration(song.duration)}</Text>
      </Pressable>
      {showDownload ? <DownloadButton song={song} /> : null}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  hint: { color: t.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyTitle: { color: t.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  error: { color: t.danger, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  card: { flex: 1, maxWidth: '48.5%' },
  cardArt: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    backgroundColor: t.backgroundElement,
    borderWidth: 1,
    borderColor: t.cardBorder,
  },
  placeholder: {},
  cardTitle: { color: t.text, fontSize: 14, fontWeight: '600', marginTop: 8 },
  cardTitleLarge: { fontSize: 15 },
  cardArtist: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
  cardArtistLarge: { fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1 },
  rowTitle: { color: t.text, fontSize: 15, fontWeight: '500' },
  rowSub: { color: t.textSecondary, fontSize: 13, marginTop: 1 },
  duration: { color: t.textFaint, fontSize: 13 },
  activeText: { color: t.amber },
});
