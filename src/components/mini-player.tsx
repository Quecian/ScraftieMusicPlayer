import { memo, useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, type GestureType } from 'react-native-gesture-handler';
import TrackPlayer, {
  State,
  useActiveTrack,
  usePlaybackState,
} from 'react-native-track-player';
import { Pause, Play, SkipForward } from 'lucide-react-native';

import type { ThemePalette } from '@/constants/theme';
import { useGuardedProgress } from '@/hooks/use-guarded-progress';
import { useTheme } from '@/hooks/use-theme';
import { userPause, userPlay } from '@/services/playback-intent';
import { useCurrentTrack } from '@/stores/player/queue';

/**
 * The bar's artwork, memoized on its URI (round-2 fix pass,
 * 2026-12-08 - Item Zero re-test ii). The bar re-renders on
 * every progress tick; before this split, each render handed
 * the Image a brand-new source object, re-setting the native
 * source and flashing the placeholder - under Daylight Vinyl
 * the placeholder is a light solid, which read on his
 * recording as the bar "washing out" right after a track tap
 * on Home. Keyed on the URI, the image element (and its
 * source) is now stable across every render that isn't an
 * actual artwork change.
 */
const MiniArt = memo(function MiniArt({ uri }: { uri?: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const source = useMemo(() => (uri ? { uri } : null), [uri]);
  if (!source) return <View style={[styles.art, styles.artPlaceholder]} />;
  return <Image source={source} style={styles.art} />;
});

export interface MiniPlayerProps {
  /** Tap on the bar: expand the player sheet. */
  onExpand: () => void;
  /**
   * Finger-tracked upward pull that raises the queue sheet directly
   * (built by player-sheet.tsx, which owns the sheet's shared
   * values). The Pan only claims clearly-vertical drags — failOffsetX
   * lets horizontal movement fall through — so the play/next buttons
   * inside still tap normally; a tap never travels far enough to
   * activate it.
   */
  queueGesture: GestureType;
}

/**
 * Mini player bar — the collapsed rest state of the player sheet.
 * Rendered by PlayerSheet in the root layout's flow, exactly where
 * it has always sat over the library screens.
 */
export function MiniPlayer({ onExpand, queueGesture }: MiniPlayerProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // The bar's track comes from the single queue publication
  // (the copied Jellify store, stores/player/queue.ts - the
  // correction pass's store, replaced 2026-12-08), the same
  // source as the queue highlight, counter, and pinned bar,
  // so this bar can never name a different song than they do.
  // The engine hook remains only as a fallback before the
  // store's first publish lands.
  const publishedTrack = useCurrentTrack();
  const engineTrack = useActiveTrack();
  const track = publishedTrack ?? engineTrack;
  const { state } = usePlaybackState();
  // Guarded progress (round-2): RNTP's useProgress could
  // publish the previous track's position across a change;
  // the guarded hook discards any poll that spans a change.
  const { position, duration: engineDuration } = useGuardedProgress(1000);
  // The progress scale's TOTAL is the now-playing RECORD's
  // duration (pass 2, 2026-12-08 - the same rule as the full
  // player): this bar's track already comes from the store's
  // publication, so its duration is the record's, and the
  // engine clock's duration is only the fallback for a record
  // that carries none. The elapsed position stays on the
  // progress clock.
  const duration =
    track?.duration && track.duration > 0 ? track.duration : engineDuration;

  if (!track) return null;

  const playing = state === State.Playing || state === State.Buffering;
  const progress = duration > 0 ? position / duration : 0;

  return (
    <GestureDetector gesture={queueGesture}>
      <View style={styles.wrap} collapsable={false}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
        </View>
        <Pressable style={styles.row} onPress={onExpand}>
          <MiniArt uri={track.artwork} />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title ?? 'Unknown title'}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist ?? ''}
            </Text>
          </View>
          <Pressable
            style={styles.control}
            hitSlop={10}
            onPress={() => (playing ? userPause() : userPlay())}>
            {playing ? (
              <Pause size={24} color={theme.text} />
            ) : (
              <Play size={24} color={theme.text} />
            )}
          </Pressable>
          <Pressable style={styles.control} hitSlop={10} onPress={() => TrackPlayer.skipToNext()}>
            <SkipForward size={24} color={theme.text} />
          </Pressable>
        </Pressable>
      </View>
    </GestureDetector>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  wrap: { backgroundColor: t.backgroundElement, borderTopWidth: 1, borderTopColor: t.border },
  progressTrack: { height: 2, backgroundColor: t.progressTrack },
  progressFill: { height: 2, backgroundColor: t.amber },
  // Enlarged for large fingers (his ruling, 2026-12-08 fix pass):
  // 12 vertical padding + 52 artwork + 12 = a 76dp row, ≈79dp
  // with the progress line and top border (was ≈67dp). Nothing
  // else keys off the old height: the bar is in-flow in the root
  // layout (screens shrink to fit), the player/queue sheets are
  // full-screen absolutes whose rest positions are 0 / screenH,
  // and the swipe-up gesture rides this bar's own surface, which
  // just got taller with it.
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12, gap: 12 },
  art: { width: 52, height: 52, borderRadius: 7, backgroundColor: t.backgroundSelected },
  artPlaceholder: {},
  text: { flex: 1 },
  title: { color: t.text, fontSize: 16, fontWeight: '600' },
  artist: { color: t.textSecondary, fontSize: 14 },
  control: { paddingHorizontal: 10, paddingVertical: 8 },
});
