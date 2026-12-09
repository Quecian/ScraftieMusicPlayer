import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { GestureDetector, type GestureType } from 'react-native-gesture-handler';
import TrackPlayer, {
  Event,
  RepeatMode,
  State,
  useActiveTrack,
  usePlaybackState,
  useTrackPlayerEvents,
} from 'react-native-track-player';
import {
  ChevronDown,
  Pause,
  Play,
  Radio,
  Repeat,
  Search,
  Shuffle,
  SkipForward,
} from 'lucide-react-native';
import Queue, {
  type QueueDragPositionChangeEvent,
  type QueueDragStartEvent,
} from '@/components/Queue';
import type { ThemePalette } from '@/constants/theme';
import { useGuardedProgress } from '@/hooks/use-guarded-progress';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration } from '@/lib/subsonic';
import { commitNowPlayingById, syncQueueFromEngine } from '@/player/queuing';
import { isShuffleSnapshotActive, setQueueShuffle } from '@/services/playback';
import { userPause, userPlay } from '@/services/playback-intent';
import { useCurrentIndex, useCurrentTrack, usePlayQueue } from '@/stores/player/queue';
import { useStore } from '@/store/use-store';

export interface QueueContentProps {
  /** Dismiss the queue sheet back to whatever is beneath it (player or mini). */
  onClose: () => void;
  /** Mini-bar tap: swap the queue sheet for the player sheet. */
  onOpenPlayer: () => void;
  /**
   * Remount counter for the list, bumped by player-sheet each
   * time the queue sheet's open spring settles (fix pass,
   * 2026-12-08): drax measures its provider root's on-screen
   * position exactly once per mount and positions the dragged
   * row from it, so the list must (re)mount with the sheet at
   * rest in the open position, never mid-spring or parked.
   */
  listEpoch: number;
  /**
   * Finger-tracked downward drag that dismisses the sheet. Attached
   * to the header zone ONLY, so the list below keeps its own scroll
   * and row-drag reorder untouched once the sheet is open.
   */
  headerGesture: GestureType;
}

/**
 * A queue-row-sized version of a track's artwork URL: the
 * Subsonic getCoverArt URLs this app builds carry a size
 * parameter (600, for the player); the pinned bar rewrites it
 * to 150 (Navidrome serves and caches the smaller rendition).
 */
function thumbArtworkUrl(url: string): string {
  return url.replace(/([?&]size=)\d+/, (_m, p1: string) => `${p1}150`);
}

/** Where an item lands in the index if the element at `from`
 *  moves to `to` (used for the live counter while a drag is in
 *  flight - the counter follows the playing song's slot). */
function indexAfterMove(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < index && to >= index) return index - 1;
  if (from > index && to <= index) return index + 1;
  return index;
}

/** The "X of Y • total • ends …" line, self-subscribed: its
 *  remaining-time math needs live progress, but the list body
 *  must not tick. Reads the GUARDED progress hook so a poll can
 *  never publish the previous track's position across a change. */
function QueueSubheader({
  totalRuntime,
  remainingAfter,
  activeIndex,
  count,
}: {
  totalRuntime: number;
  remainingAfter: (activeIndex: number, remainingCurrent: number) => number;
  activeIndex: number;
  count: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { position, duration } = useGuardedProgress(500);
  const remaining = remainingAfter(activeIndex, Math.max(0, (duration || 0) - position));
  const endLabel = new Date(Date.now() + remaining * 1000).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <Text style={styles.subheader}>
      {count > 0 ? activeIndex + 1 : 0} of {count} • {formatDuration(totalRuntime)} total • ends{' '}
      {endLabel}
    </Text>
  );
}

/**
 * "Up next" - the full queue, rendered inside the queue sheet
 * (components/player-sheet.tsx) - no longer a navigation route.
 *
 * THE LIST WAS JELLIFY'S (2026-12-08, the copied-queue pass):
 * at his direction ("time to break a rule, we do need to copy
 * the code for the queue"), the correction pass's adapted
 * DraggableFlatList implementation was replaced with a direct
 * port of Jellify's queue (MIT; attribution in the copied
 * files): components/Queue rendered their DraxList over
 * LegendList, stores/player/queue.ts is their zustand store
 * holding the queue and the current index together, and
 * player/queuing/reorder.ts is their atomic reorder commit
 * (remember the playing track by identity, perform the engine
 * reorder, read the ACTUAL queue back, re-derive the index by
 * track ID, one setState). Seams translated: the engine
 * (react-native-track-player for their Nitro Player), the UI
 * kit (our theme tokens and row content for Tamagui), and
 * storage (in-memory; their MMKV persistence not carried
 * over). Full account: IMPLEMENTATION_NOTES, copied-queue
 * section.
 *
 * OWN-DRAG PASS (2026-12-08, night): the store and the
 * reorder commit above remain the copied Jellify pieces,
 * untouched. The LIST's drag layer does not: after the
 * dragged row failed to paint on device across three
 * react-native-drax constructions, DeGarrius ordered the
 * drag owned end to end, and components/Queue now renders
 * the floating row itself over a plain LegendList, with its
 * own gesture, slot math, displacement, and auto-scroll.
 * react-native-drax is removed from the app. Full account:
 * IMPLEMENTATION_NOTES, own-drag pass section, and the
 * header of components/Queue/index.tsx.
 *
 * What remains Scraftie's here is the sheet chrome around the
 * list: the header (dismiss zone, shuffle/repeat), the
 * counter subheader, the search + source chip, and the pinned
 * bar. All of it reads the copied store - the header counter
 * is the store's currentIndex (following the playing song's
 * slot live during a drag, via the list's drag callbacks and
 * ephemeral state below), and the pinned bar's track is the
 * store's current track, the same single publication the
 * rows' highlight reads.
 */
export function QueueContent({ onClose, onOpenPlayer, headerGesture, listEpoch }: QueueContentProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // The queue and the now-playing index: the copied store's
  // publication. This component holds NO queue state of its
  // own - only ephemeral drag state for the live counter.
  const tracks = usePlayQueue();
  const currentIndex = useCurrentIndex();
  const publishedTrack = useCurrentTrack();
  const [query, setQuery] = useState('');
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(RepeatMode.Off);
  // Ephemeral drag state for the LIVE counter (Musicolet
  // behavior): where the drag started and where the dragged
  // row currently hovers. Display-only - the committed index
  // in the store does not move until the drop's reorder
  // commit lands.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragHover, setDragHover] = useState<number | null>(null);
  const queueSource = useStore((s) => s.queueSource);
  const activeTrack = useActiveTrack();
  const { state } = usePlaybackState();

  // Shuffle/repeat state lives outside React (TrackPlayer's
  // repeat mode; the queue-order snapshot in services/playback)
  // and the full player can change it too — re-read both
  // whenever this sheet refreshes so the header never shows a
  // stale state (audit fix, 2026-12-07; same treatment as
  // player-content).
  const refreshChrome = useCallback(() => {
    TrackPlayer.getRepeatMode().then(setRepeatMode).catch(() => {});
    setShuffleOn(isShuffleSnapshotActive());
  }, []);

  useEffect(() => {
    void syncQueueFromEngine();
    refreshChrome();
  }, [refreshChrome]);

  useTrackPlayerEvents(
    [Event.PlaybackActiveTrackChanged, Event.PlaybackQueueEnded],
    (event) => {
      // Publication pass (2026-12-08): same instant commit
      // as player-sheet's central listener (idempotent - the
      // second caller finds the index already correct and
      // publishes nothing). The pinned bar and counter in
      // THIS sheet were the surfaces filmed trailing ~2s
      // behind a change; they read the store, so the store
      // committing in the event's own tick is what closes
      // that gap. The sync remains the reconciler.
      if (event.type === Event.PlaybackActiveTrackChanged) {
        // The event's index rides along (follow-up pass,
        // item 7): duplicate songs anchor the playing copy.
        commitNowPlayingById(event.track ? String(event.track.id) : undefined, event.index);
      }
      void syncQueueFromEngine();
      refreshChrome();
    },
  );

  // The header counter's index: while a drag is in flight, it
  // follows the playing song's live slot (the dragged row's
  // hover position carried through the same permutation a
  // drop would apply); otherwise it is the store's committed,
  // ID-derived index.
  const committedIndex = currentIndex ?? -1;
  const displayIndex =
    dragFrom !== null && dragHover !== null && committedIndex >= 0
      ? indexAfterMove(committedIndex, dragFrom, dragHover)
      : committedIndex >= 0
        ? committedIndex
        : 0;

  const totalRuntime = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.duration ?? 0), 0),
    [tracks],
  );
  const remainingAfter = useCallback(
    (index: number, remainingCurrent: number) =>
      remainingCurrent +
      tracks.slice(index + 1).reduce((sum, t) => sum + (t.duration ?? 0), 0),
    [tracks],
  );

  const filtering = query.trim().length > 0;
  const visible = useMemo(
    () =>
      filtering
        ? tracks.filter(
            (t) =>
              (t.title ?? '').toLowerCase().includes(query.toLowerCase()) ||
              (t.artist ?? '').toLowerCase().includes(query.toLowerCase()),
          )
        : tracks,
    [filtering, tracks, query],
  );

  async function cycleRepeat() {
    const next =
      repeatMode === RepeatMode.Off
        ? RepeatMode.Queue
        : repeatMode === RepeatMode.Queue
          ? RepeatMode.Track
          : RepeatMode.Off;
    await TrackPlayer.setRepeatMode(next);
    setRepeatMode(next);
  }

  const playing = state === State.Playing || state === State.Buffering;
  // The pinned bar's track: the store's publication first
  // (the same source as the highlight and counter), the
  // engine hook only before the first publish lands.
  const barTrack = publishedTrack ?? activeTrack;

  // The list element is MEMOIZED behind stable drag callbacks
  // (visual fix pass, 2026-12-08). Before this, the callbacks
  // were inline arrows, so every render of this component -
  // above all the per-slot-change drag state that drives the
  // live counter above - re-rendered the Queue and every row
  // with it. In the drax era that storm re-registered and
  // re-measured every row mid-drag (the blanked list, the
  // gaps, the doubled rows); in the own-drag construction
  // (2026-12-08) a row re-render rebuilds its gesture objects
  // and re-reads its store subscriptions, which a live drag
  // must not churn either - the drag's moving parts live in
  // shared values the rows read without rendering. Jellify's
  // queue never re-renders during a drag; with the element
  // memoized, neither does ours - this component still
  // re-renders for the counter, but the list subtree is
  // skipped. See IMPLEMENTATION_NOTES, queue visual fix pass
  // and own-drag pass.
  const handleQueueDragStart = useCallback((e: QueueDragStartEvent) => {
    setDragFrom(e.index);
    setDragHover(e.index);
  }, []);
  const handleQueueDragPositionChange = useCallback(
    (e: QueueDragPositionChangeEvent) => {
      if (e.toIndex != null) setDragHover(e.toIndex);
    },
    [],
  );
  const handleQueueDragEnd = useCallback(() => {
    setDragFrom(null);
    setDragHover(null);
  }, []);
  const queueData = filtering ? visible : undefined;
  const queueElement = useMemo(
    () => (
      <Queue
        key={listEpoch}
        data={queueData}
        draggable={!filtering}
        onDragStart={handleQueueDragStart}
        onDragPositionChange={handleQueueDragPositionChange}
        onDragEnd={handleQueueDragEnd}
      />
    ),
    [
      listEpoch,
      queueData,
      filtering,
      handleQueueDragStart,
      handleQueueDragPositionChange,
      handleQueueDragEnd,
    ],
  );

  return (
    <View style={styles.container}>
      {/* Header - the sheet's drag-to-dismiss zone (chevron tap also closes). */}
      <GestureDetector gesture={headerGesture}>
        <View style={styles.header} collapsable={false}>
          <Pressable hitSlop={10} onPress={onClose}>
            <ChevronDown size={26} color={theme.amber} />
          </Pressable>
          <Text style={styles.headerTitle}>Up next</Text>
          <Pressable
            hitSlop={8}
            onPress={async () => {
              const next = !shuffleOn;
              await setQueueShuffle(next);
              // Reflect the snapshot (the source of truth), not
              // the request - a too-short queue cannot shuffle.
              setShuffleOn(isShuffleSnapshotActive());
              // The shuffle permuted the engine's upcoming
              // order without a track change: re-sync the store
              // so the list shows the order the engine now
              // holds.
              void syncQueueFromEngine();
            }}>
            <Shuffle size={20} color={shuffleOn ? theme.amber : theme.textSecondary} />
          </Pressable>
          <Pressable hitSlop={8} onPress={cycleRepeat}>
            <Repeat
              size={20}
              color={repeatMode !== RepeatMode.Off ? theme.amber : theme.textSecondary}
            />
          </Pressable>
        </View>
      </GestureDetector>
      <QueueSubheader
        totalRuntime={totalRuntime}
        remainingAfter={remainingAfter}
        activeIndex={displayIndex}
        count={tracks.length}
      />

      {/* Search + source chip */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={16} color={theme.textFaint} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search queue"
            placeholderTextColor={theme.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <View style={styles.sourceChip}>
          <Radio size={14} color={theme.amber} />
          <Text style={styles.sourceChipText} numberOfLines={1}>
            {queueSource}
          </Text>
        </View>
      </View>
      {filtering ? (
        <Text style={styles.filterNote}>Clear the search to drag-reorder the queue.</Text>
      ) : null}

      {tracks.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.hint}>Queue is empty. Play something from your library.</Text>
        </View>
      ) : (
        queueElement
      )}

      {/* Pinned mini-player - tap swaps the queue sheet for the player sheet.
          Its track comes from the SAME single store publication as the
          highlight and the counter: the old bar read useActiveTrack()
          while the list read local state, and the two disagreeing
          mid-transition is what superimposed two songs' text here. The
          engine hook remains only as a fallback before the store's first
          publish lands. */}
      {barTrack ? (
        <Pressable style={styles.miniBar} onPress={onOpenPlayer}>
          {barTrack.artwork ? (
            <ExpoImage
              source={{ uri: thumbArtworkUrl(barTrack.artwork) }}
              style={styles.miniArt}
              cachePolicy="memory-disk"
              transition={0}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.miniArt, styles.thumbPlaceholder]} />
          )}
          <Text style={styles.miniText} numberOfLines={1}>
            {barTrack.title ?? ''} • {barTrack.artist ?? ''}
          </Text>
          <Pressable
            hitSlop={8}
            style={styles.miniControl}
            onPress={() => (playing ? userPause() : userPlay())}>
            {playing ? (
              <Pause size={19} color={theme.onAccent} />
            ) : (
              <Play size={19} color={theme.onAccent} />
            )}
          </Pressable>
          <Pressable hitSlop={8} style={styles.miniControl} onPress={() => TrackPlayer.skipToNext()}>
            <SkipForward size={19} color={theme.onAccent} />
          </Pressable>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 48 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16 },
  headerTitle: { color: t.text, fontSize: 24, fontWeight: '700', flex: 1, textAlign: 'center' },
  subheader: { color: t.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 6 },
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 14, alignItems: 'center' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: t.backgroundElement,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: t.border,
    paddingHorizontal: 10,
    height: 40,
    flex: 1.1,
  },
  searchInput: { flex: 1, color: t.text, fontSize: 14, minWidth: 0 },
  sourceChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: t.amberDim,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 40,
  },
  sourceChipText: { color: t.amber, fontSize: 14, fontWeight: '600', flex: 1 },
  filterNote: { color: t.textFaint, fontSize: 12, paddingHorizontal: 16, marginTop: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  hint: { color: t.textSecondary, fontSize: 14, textAlign: 'center' },
  miniBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 12,
    backgroundColor: t.amber,
    borderRadius: 14,
    padding: 10,
  },
  miniArt: { width: 38, height: 38, borderRadius: 6, backgroundColor: t.backgroundSelected },
  thumbPlaceholder: { backgroundColor: t.backgroundSelected },
  miniText: { flex: 1, color: t.onAccent, fontSize: 14, fontWeight: '700' },
  miniControl: { padding: 6 },
});
