import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  Gesture,
  GestureDetector,
  type GestureType,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { runOnJS } from 'react-native-worklets';
import TrackPlayer, {
  Event,
  RepeatMode,
  State,
  useActiveTrack,
  usePlaybackState,
  useTrackPlayerEvents,
  type Track,
} from 'react-native-track-player';
import { getColors } from 'react-native-image-colors';
import {
  AudioLines,
  Cast,
  ChevronUp,
  Heart,
  ListMusic,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';

import { DownloadButton } from '@/components/download-button';
import { SHEET_TUNING } from '@/components/player-sheet';
import { WaveformSeekbar } from '@/components/waveform-seekbar';
import type { ThemePalette } from '@/constants/theme';
import { pollProgressOnce, useGuardedProgress } from '@/hooks/use-guarded-progress';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration, getLyrics, starSong, unstarSong, type Song } from '@/lib/subsonic';
import {
  getTrackMeta,
  isShuffleSnapshotActive,
  setQueueShuffle,
} from '@/services/playback';
import { syncQueueFromEngine } from '@/player/queuing';
import { perfCount } from '@/services/perf-counters';
import { journalEvent } from '@/services/playback-journal';
import { skipPreviousOrRestart, userPause, userPlay } from '@/services/playback-intent';
import { cancelSleepTimer, setSleepTimer } from '@/services/sleep-timer';
import {
  useCurrentEntryId,
  useCurrentIndex,
  usePlayerQueueStore,
  usePlayQueue,
} from '@/stores/player/queue';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@/store/use-store';

const SLEEP_OPTIONS = [5, 10, 15, 30, 45, 60];

/**
 * Album art edge length (px) for the player, from the window
 * size: grows modestly on tall screens, shrinks a touch on short
 * ones so the control cluster still fits; screen width minus the
 * sliding panel's horizontal padding is always the hard limit.
 * (The slide's stride is the full sheet width since the
 * 2026-12-08 frame rework — player-sheet.tsx owns that number.)
 */
export function playerArtSize(winW: number, winH: number): number {
  return Math.round(Math.max(272, Math.min(winW - 40, winH * 0.42, 380)));
}

/**
 * Fixed height of the STATIONARY metadata block under the
 * sliding frame (title up to 2 lines + artist + album, with
 * their margins). Fixed so the layout below the frame never
 * shifts with a track's title length. (Correction pass,
 * item A: the block used to live inside each sliding panel;
 * it is now one stationary layer - see the frame below.)
 */
const PANEL_META_HEIGHT = 118;

/**
 * The player's backdrop is artwork-tinted and DARK in every
 * theme; when a track has no artwork (or a sample fails), the
 * fallback ground must stay dark too — under the light theme the
 * palette background is ivory, which would leave the player's
 * light on-tint text on a light ground. Warm near-black, in the
 * family's voice.
 */
const DARK_TINT_FALLBACK = '#171310';

function baseTintFor(theme: ThemePalette): string {
  return theme.isDark ? theme.background : DARK_TINT_FALLBACK;
}

/** Duration of the background tint crossfade (fix pass, item 4). */
const TINT_FADE_MS = 380;

/** Verified seek (round-3, item 1): how long the verifier
 *  polls the engine for the seek to land, and how close the
 *  engine's position must be to the target to count as
 *  landed. The display may hold the target only inside this
 *  window - a position the engine is verifiably taking. */
const SEEK_VERIFY_WINDOW_MS = 2000;
const SEEK_VERIFY_TOLERANCE_S = 1.5;

/**
 * The sliding card strip's transform owner (round-2, Item
 * Zero). The strip's animated style is computed HERE, inside a
 * memoized leaf, from the slide shared value - not in
 * PlayerContent's body. PlayerContent re-renders on every
 * progress tick and every refresh; before this split, each of
 * those renders rebuilt the strip's style object and
 * reconciled all three panels (six large image elements with
 * freshly created source objects among them). Now a parent
 * re-render whose panels didn't change costs this frame
 * nothing: React.memo skips it unless the children (the
 * panels) actually changed, and the transform itself lives on
 * the UI thread via the shared value.
 */
const SlidingFrame = memo(function SlidingFrame({
  slideX,
  width,
  style,
  children,
}: {
  slideX: SharedValue<number>;
  width: number;
  style: object;
  children: React.ReactNode;
}) {
  const slideStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: slideX.value - width }] }),
    [width],
  );
  return <Animated.View style={[style, slideStyle]}>{children}</Animated.View>;
});

/**
 * One panel of the sliding frame: ARTWORK ONLY (correction
 * pass, item A — his explicit ruling, 2026-12-08 15:58:
 * "the title, artist and everything else with the text
 * SHOULDN'T MOVE with the album art"). Round 3 rendered each
 * panel's metadata text inside the panel and crossfaded it
 * by slide progress; on device the titles rode the panels
 * and doubled across the seam. No text is rendered inside a
 * sliding panel anymore: the metadata lives in ONE
 * stationary block under the frame (see the render below)
 * and changes in place through the text-fade controller,
 * identically for every change path.
 *
 * ART FLASH FIX (2026-12-08, his ruling at 17:04: on a track
 * change the art briefly showed the PREVIOUS song's cover;
 * once the new track commits, the previous cover must be
 * unreachable, not even for one frame). The mechanism was
 * here: the panels are keyed by POSITION (offset -1/0/+1),
 * so the strip's three Image elements are permanent
 * fixtures. On a change, the window re-derived around the
 * new index, the slide offset reset to rest, and the CENTER
 * panel's Image — the very element that had been painting
 * the old cover — simply received the new track's URI as a
 * swapped source. React Native's Image does not blank on a
 * source swap: on Android it keeps the currently displayed
 * bitmap on screen until the replacement has loaded and
 * decoded (with the default 300ms fade on top), so for a
 * sub-second window after the commit the centered element
 * was still painting the previous cover — the new → old →
 * new flash he saw (the slid-in side panel had shown the
 * new cover during the slide; at settle, the center element
 * re-showed the old one until its new bitmap arrived). A
 * fresh `source={{ uri }}` object literal on every render
 * (progress ticks included) re-set the native source on top
 * of that — the same pattern the mini player's comment
 * documents as a flash source.
 *
 * The fix closes it by construction: the Image is KEYED BY
 * ITS ARTWORK URI, so a cover change unmounts the old Image
 * in the same render commit and mounts a fresh one, which
 * paints only the panel's background until the new bitmap
 * decodes — no live element holds the previous bitmap, so
 * no frame can show it. The source object is memoized per
 * URI so unrelated re-renders never re-set it, the panel is
 * memoized so progress ticks skip it entirely, and
 * fadeDuration is 0 so the new cover appears the instant it
 * decodes instead of crossfading in. Consecutive tracks
 * sharing one cover (same album) share the URI: the key is
 * unchanged, the element persists, and the cover it shows
 * IS the new track's cover.
 *
 * PASS 2 (2026-12-08, the no-reset strip): the panels
 * themselves are now keyed by queue ENTRY ID (see
 * windowEntries in PlayerContent), never by position. A
 * panel element is created for one entry and only ever
 * receives that entry's track, so no element is ever
 * re-purposed for a different song; the URI keying above
 * remains as the bitmap-level guard inside each panel.
 */
const ArtPanel = memo(function ArtPanel({
  panelTrack,
  artSize,
  width,
  styles,
}: {
  panelTrack: Track | undefined;
  artSize: number;
  width: number;
  styles: ReturnType<typeof createStyles>;
}) {
  const artwork = panelTrack?.artwork;
  const source = useMemo(() => (artwork ? { uri: artwork } : null), [artwork]);
  return (
    <View style={[styles.cardPanel, { width }]}>
      {source ? (
        <Image
          key={source.uri}
          source={source}
          fadeDuration={0}
          style={[styles.panelArt, { width: artSize, height: artSize }]}
        />
      ) : (
        <View style={[styles.panelArt, { width: artSize, height: artSize }]} />
      )}
    </View>
  );
});

export interface PlayerContentProps {
  /** Collapse the player sheet back to the mini player. */
  onCollapse: () => void;
  /** Open the queue sheet (tap path; the tracked drag is queuePullGesture). */
  onOpenQueue: () => void;
  /**
   * Composed gesture for the track card: horizontal pans slide
   * the whole frame (and commit to a skip), vertical pans drag
   * the sheet down to mini or pull the queue sheet up
   * (finger-tracked). Built by player-sheet.tsx, which owns the
   * sheet's shared values.
   */
  artGesture: ReturnType<typeof Gesture.Race>;
  /**
   * Live horizontal offset of the frame slide, written by the
   * card pan in player-sheet.tsx and read by the sliding frame
   * below: 0 at rest, negative toward next, positive toward
   * previous.
   */
  artSlideX: SharedValue<number>;
  /**
   * Exactly-once lock for the slide: set by player-sheet.tsx when
   * a slide commits, cleared here (and there) once the resulting
   * track change has been absorbed into the queue refresh.
   */
  artSlideLocked: SharedValue<boolean>;
  /** Vertical sheet-drag gesture for the header zone (pill row). */
  headerGesture: GestureType;
  /** Finger-tracked upward pull that raises the queue sheet, for the bottom grab strip. */
  queuePullGesture: GestureType;
}

/**
 * Now Playing body, rendered inside the player sheet
 * (components/player-sheet.tsx) — no longer a navigation route.
 * Everything below the header zone scrolls; the header zone (pill
 * row + the sliding track frame) is deliberately OUTSIDE the
 * ScrollView so the gestures attached there never fight the
 * scroll — and so a vertical pan on the frame can raise the
 * queue without scroll arbitration.
 */
export function PlayerContent({
  onCollapse,
  onOpenQueue,
  artGesture,
  artSlideX,
  artSlideLocked,
  headerGesture,
  queuePullGesture,
}: PlayerContentProps) {
  const track = useActiveTrack();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { width: winW, height: winH } = useWindowDimensions();
  const { state } = usePlaybackState();
  // Guarded progress (round-2, Items Zero + 2b/2d): RNTP's
  // useProgress could publish the previous track's position
  // across a change or a seek; this hook discards any poll
  // that spans a track change and resets honestly at zero.
  const { position: rawPosition, duration: rawDuration } = useGuardedProgress(500);
  const session = useStore((s) => s.session);
  const favoriteIds = useStore((s) => s.favoriteIds);
  const setFavoriteIds = useStore((s) => s.setFavoriteIds);
  const sleepTimerEndsAt = useStore((s) => s.sleepTimerEndsAt);

  const [repeatMode, setRepeatMode] = useState<RepeatMode>(RepeatMode.Off);
  const [shuffleOn, setShuffleOn] = useState(false);
  // The queue window, index, and total come from the SINGLE
  // queue publication (the copied Jellify store,
  // stores/player/queue.ts, fed by player/queuing's
  // syncQueueFromEngine and reorder commit - the correction
  // pass's store/use-queue.ts + services/queue-sync.ts,
  // replaced 2026-12-08). This screen used to run its own
  // generation-guarded engine refresh and publish its own
  // window/index; the queue sheet published its own too, and
  // the two could disagree — the root cause family behind the
  // pinned-bar text doubling and the counter flicker. Now the
  // window is a pure derivation of the store's queue +
  // ID-derived index: [previous, current, next] around the
  // playing song. Before the store's first publish lands, the
  // center falls back to the live active track and the sides
  // render empty, as before.
  const qTracks = usePlayQueue();
  const qActiveIndex = useCurrentIndex() ?? -1;
  const qEntryIds = usePlayerQueueStore(useShallow((s) => s.queueEntryIds));
  const currentEntryId = useCurrentEntryId();
  const queueIndex = qActiveIndex >= 0 ? qActiveIndex : 0;
  const queueTotal = qTracks.length;
  const windowTracks = useMemo<(Track | undefined)[]>(() => {
    if (qActiveIndex >= 0 && qTracks.length > 0) {
      return [
        qTracks[qActiveIndex - 1],
        qTracks[qActiveIndex] ?? track,
        qTracks[qActiveIndex + 1],
      ];
    }
    return [undefined, track, undefined];
  }, [qTracks, qActiveIndex, track]);
  // The same window as ENTRY-keyed panels (pass 2,
  // 2026-12-08 - the no-reset strip): each panel is bound to
  // a queue ENTRY ID, never to a position, so a panel element
  // is created for one entry and only ever renders that
  // entry's track. When the window rotates after a skip, the
  // surviving panels keep their elements (and their mounted
  // Images) and simply change slots; the entering panel is a
  // fresh element for the entering entry. The key falls back
  // to the track ID only while the store's entry-ID array has
  // not yet aligned with the queue (a first-publish
  // transient), and to a positional sentinel for an empty
  // side panel before any publish.
  const windowEntries = useMemo<{ key: string; track: Track | undefined }[]>(() => {
    if (qActiveIndex >= 0 && qTracks.length > 0) {
      return ([-1, 0, 1] as const).map((offset) => {
        const i = qActiveIndex + offset;
        const t = windowTracks[offset + 1];
        return {
          key: qEntryIds[i] ?? (t ? `track-${String(t.id)}` : `empty-${offset}`),
          track: t,
        };
      });
    }
    return [
      { key: 'empty-prev', track: undefined },
      {
        key: currentEntryId ?? (track ? `track-${String(track.id)}` : 'empty-center'),
        track,
      },
      { key: 'empty-next', track: undefined },
    ];
  }, [qTracks, qEntryIds, qActiveIndex, windowTracks, currentEntryId, track]);
  // THE now-playing record (publication pass, 2026-12-08 -
  // his directive: preloaded metadata, resolved by playback
  // ID, published once). The center of the window IS the
  // current track's full record, resolved synchronously from
  // the store's queue by the store's ID-derived index - the
  // same record the pill, the panels, the pinned bar, and
  // the mini player read. Every display surface in this
  // screen (text block, format line, duration fallback)
  // reads THIS, so they can only ever describe the same
  // song. Before the store's first publish lands it falls
  // back to the engine's active track, as before.
  const liveCenterTrack = windowTracks[1] ?? track;
  const liveCenterId = liveCenterTrack ? String(liveCenterTrack.id) : null;
  // Tint samples, cached BY ARTWORK URI (follow-up pass,
  // item 3 - the race audit's item 5: the backdrop ran on its
  // own source and clock). The old design held ONE untagged
  // tint slot fed by an async sample keyed on the engine's
  // active track: after a commit, the backdrop's target was
  // whatever the last resolved sample happened to be - the
  // previous track's color, attributed to the new track until
  // its sample landed (the filmed tint revert). Now samples
  // live in a URI-keyed cache and the window's artwork
  // (previous, current, next) is PRELOADED into it - the
  // effect below fires whenever the store-derived window
  // changes, which includes the queue-build commit and every
  // track-change commit - so for window tracks the center's
  // tint is already in hand in the very commit the record
  // publishes, on the same clock as every other surface. A
  // sample only ever populates its OWN URI's slot, so a late
  // resolution can never be taken for another track's tint;
  // an uncached URI resolves to the theme base (see
  // resolvedCenterTint below), never to a previous color.
  const [tintByUri, setTintByUri] = useState<ReadonlyMap<string, string>>(() => new Map());
  // A ref mirror of the cache for the sampler's already-have-it
  // check (kept current in an effect; the in-flight set below
  // is the hard guard against duplicate decodes, so the
  // mirror's one-commit lag is harmless).
  const tintByUriRef = useRef(tintByUri);
  useEffect(() => {
    tintByUriRef.current = tintByUri;
  }, [tintByUri]);
  const tintInFlightRef = useRef<Set<string>>(new Set());
  // URIs whose sample FAILED (drag and art fix pass,
  // 2026-12-08): the backdrop resolves a failed URI to the
  // theme base, once, instead of holding forever for a
  // sample that already errored (see resolvedDisplayTint).
  // State, not a ref: the resolution reads it during
  // render. A later window pass may still retry the
  // sample; a success populates the cache, which the
  // resolution checks first, so a stale failure entry is
  // harmless.
  const [tintFailedUris, setTintFailedUris] = useState<ReadonlySet<string>>(() => new Set());
  const sampleTint = useCallback((uri: string | undefined) => {
    if (!uri) return;
    if (tintByUriRef.current.has(uri) || tintInFlightRef.current.has(uri)) return;
    tintInFlightRef.current.add(uri);
    // ONE sample per URI (round-2, Item Zero discipline: the
    // pre-strip code sampled three artworks per track change,
    // enqueued even for tracks a rapid skip run had already
    // left behind; the cache makes each decode happen at most
    // once per artwork, however often it enters the window).
    perfCount('colorSamples');
    getColors(uri, { fallback: '#000000', cache: true, key: uri })
      .then((result) => {
        const color =
          result.platform === 'android'
            ? result.darkMuted || result.dominant
            : result.platform === 'ios'
              ? result.background
              : result.darkMuted;
        setTintByUri((prev) => {
          if (prev.get(uri) === color) return prev;
          const next = new Map(prev);
          next.set(uri, color);
          return next;
        });
      })
      .catch(() => {
        // A failed sample leaves the URI uncached: the
        // backdrop rests at the theme base for that artwork,
        // and a later window pass may retry. The failure is
        // recorded so the backdrop resolves to the base at
        // once instead of holding for this sample.
        setTintFailedUris((prev) => {
          if (prev.has(uri)) return prev;
          const next = new Set(prev);
          next.add(uri);
          return next;
        });
      })
      .finally(() => {
        tintInFlightRef.current.delete(uri);
      });
  }, []);
  // Preload the window's artwork tints (see the cache comment
  // above): previous, current, and next, deduplicated.
  const windowArtworks = useMemo(() => {
    const uris = windowTracks
      .map((t) => t?.artwork)
      .filter((u): u is string => typeof u === 'string' && u.length > 0);
    return [...new Set(uris)];
  }, [windowTracks]);
  useEffect(() => {
    for (const uri of windowArtworks) sampleTint(uri);
  }, [windowArtworks, sampleTint]);
  // Background crossfade (fix pass item 4; round-2 item 2a —
  // his rule: transitions, not absolutes, and the background
  // stays IN PLACE). The backdrop is now a single STATIONARY
  // full-screen layer painting `committedTint`; when the
  // resolved tint for the current track changes, an overlay
  // carrying the incoming color fades in over it
  // (fadeProgress 0→1), and on completion the incoming color
  // becomes committed and the overlay resets. EVERY track
  // change melts this way — buttons, taps, natural advance,
  // AND swipes: the round-1 exemption for slide settles (the
  // tint "already traveled with the frame") is gone, because
  // the tint no longer travels — the frame's tint strip was
  // deleted in this pass and the card slides over this
  // stationary backdrop, which crossfades old → new in place.
  // (Drag and art fix pass, 2026-12-08: the fade's TARGET is
  // now the DISPLAY center's tint, an uncached sample HOLDS
  // the target instead of resolving to the base for a second
  // melt, and a retarget no longer resets the fade progress
  // - see resolvedDisplayTint and the fade effect below.)
  const [committedTint, setCommittedTint] = useState<string>(() => baseTintFor(theme));
  // The incoming color rides a shared value, not state, so the
  // fade machinery never setStates inside its own effect: the
  // overlay below reads fadeColor + fadeProgress on the UI
  // thread, and only the COMPLETED fade commits (via commitFade).
  const fadeColor = useSharedValue<string>(baseTintFor(theme));
  const fadeProgress = useSharedValue(0);
  const fadeTargetRef = useRef<string | null>(null);
  const commitFade = useCallback(
    (color: string) => {
      // A newer target superseded this fade while it ran — its
      // own completion will commit instead.
      if (fadeTargetRef.current !== color) return;
      fadeTargetRef.current = null;
      setCommittedTint(color);
      // fadeProgress is deliberately NOT reset here (follow-up
      // pass, item 2 - Claude's backdrop flicker, verified in
      // code): zeroing it in this same tick drops the overlay
      // to invisible BEFORE the committedTint state above has
      // rendered, so for that frame the screen paints the OLD
      // base color with no overlay - the backdrop visibly
      // reverts for a beat, then snaps. Left at 1, the overlay
      // (already painting exactly this color) covers until the
      // crossfade effect's resting branch performs the reset
      // after the new base commits - the handoff is seamless.
    },
    [],
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [showSleep, setShowSleep] = useState(false);
  const [showOverflow, setShowOverflow] = useState(false);
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [lyricsState, setLyricsState] = useState<'idle' | 'loading' | 'shown' | 'empty'>('idle');
  const [now, setNow] = useState(Date.now());
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Track-change housekeeping for THIS screen (correction
  // pass, item C). Publishing the queue/window/index is no
  // longer done here at all — the queue store is the single
  // publication and player/queuing (syncQueueFromEngine and
  // the reorder commit) its only writer (player-sheet's
  // listener and the queue sheet trigger the refreshes).
  // What remains here is per-screen chrome:
  //  - lyrics reset for the new track;
  //  - repeat/shuffle re-reads, so this surface can never
  //    show a state the queue sheet changed behind its back
  //    (pressing a stale "off" shuffle here used to
  //    re-snapshot the already-shuffled order and lose the
  //    original — audit fix, 2026-12-07);
  //  - the exactly-once slide lock releases (the offset
  //    reset itself no longer happens here - see the layout
  //    effect below).
  useTrackPlayerEvents([Event.PlaybackActiveTrackChanged], () => {
    setLyrics(null);
    setLyricsState('idle');
    TrackPlayer.getRepeatMode().then(setRepeatMode).catch(() => {});
    setShuffleOn(isShuffleSnapshotActive());
    artSlideLocked.value = false;
  });

  // Slide absorption (pass 2, 2026-12-08 - the no-reset
  // strip, his ruling on the full slate). SUPERSEDED by the
  // display-window driver directly below (drag and art fix
  // pass, 2026-12-08): what follows is the pass-2 record.
  // History: the reset
  // first ran in the track-change listener (follow-up pass
  // item 1 moved it into a layout effect keyed to the store's
  // current INDEX), and the defect survived on device anyway:
  // a settled frame 0:56 into Rich Spirit showed Tonight's
  // cover centered, the strip resting one panel off while
  // every other surface read Rich Spirit. Two weaknesses in
  // the index-keyed design: the numeric index can REPEAT
  // across a genuine track change (a rebuilt queue landing on
  // the same position, a duplicate-heavy reorder), and then
  // the effect never refires and a displaced offset stands;
  // and the panels were position-keyed fixtures whose content
  // was re-derived around whatever the offset happened to be.
  //
  // The pass-2 construction: panels are keyed by queue ENTRY
  // ID (windowEntries above), so each panel element belongs to
  // one entry for its whole life and can only ever paint that
  // entry's cover; and the recenter below is keyed to the
  // current ENTRY ID, which changes on EVERY track change
  // without exception (a different song, a different copy of
  // the same song, a rebuilt queue at the same numeric
  // index - the entry IDs are re-minted at queue build). It
  // runs in a LAYOUT effect in the same commit that renders
  // the new window, before that commit paints, and it cancels
  // any in-flight slide animation first, so no surviving
  // animation can rewrite the offset after the recenter.
  // Every painted frame is therefore one of two kinds: a
  // gesture frame (the window the gesture started on, the
  // offset the finger or its completion animation - the panel
  // under the viewport is the current entry or the neighbor
  // being deliberately slid in), or a settled frame (offset
  // exactly 0, the current entry's own panel centered). A
  // frame with a stale offset over a new window cannot be
  // painted, because the offset's return to rest is part of
  // the same commit that publishes the window, never a later
  // step. Before the store's first publish the key falls back
  // to the engine track's ID, which likewise changes per
  // track.
  const centerEntryKey = currentEntryId ?? liveCenterId;

  // ------------------------------------------------------------
  // THE DISPLAY WINDOW + SLIDE DRIVER (drag and art fix pass,
  // 2026-12-08 - his art-transition spec, set from the
  // reference recording the same evening: on EVERY track
  // change - button, swipe, queue tap, natural advance - the
  // covers move as ONE side-by-side horizontal slide of
  // full-size panels, no crossfade between covers, no scale;
  // the backdrop crossfades once, after the new cover has
  // centered, never before it and never reverting).
  //
  // Pass 2's strip rendered the LIVE window and recentered
  // in the commit that published it, so a change with no
  // finger on the art (button, tap, natural advance) CUT
  // from cover to cover - there was no slide to absorb. The
  // strip now renders a DISPLAY window that lags the live
  // one by exactly one slide:
  //
  // - A change lands with the offset at rest: it came from
  //   a button, a queue tap, or the engine advancing - no
  //   gesture carried the neighbor in. If the new center is
  //   one of the displayed neighbors, the driver animates
  //   the offset to that panel with the gesture commit's
  //   own timing (SHEET_TUNING.artSlideDuration), and only
  //   when the slide completes does the display window
  //   rotate to the live one, recentering in that same
  //   pre-paint commit (pendingRecenter below), so the
  //   cover that slid in IS the cover at rest. A change to
  //   a non-neighbor (a far queue tap, a rebuilt queue) has
  //   no panel in the strip and cuts, pre-paint, here.
  // - A change lands with the offset displaced: a gesture
  //   commit already slid the neighbor to center (its
  //   completion animation ends at exactly one stride
  //   before it fires the skip), or a finger is mid-drag
  //   when the engine advances on its own. Absorb, exactly
  //   as pass 2 did: cancel, zero, rotate - pre-paint.
  // - A change lands while a programmatic slide is in
  //   flight: the slide is left to finish (its completion
  //   commits the live window as it stands then, and the
  //   recenter re-runs the driver for any change beyond
  //   it), except a change BACK to the displayed center,
  //   which cancels the slide and settles home. Rapid skip
  //   chains read as slide, slide - never a displaced
  //   rest, never a wrong cover at rest.
  //
  // The backdrop reads the DISPLAY center (see
  // resolvedDisplayTint below), so its crossfade can only
  // start once the new cover has centered, and art and
  // backdrop are keyed to the same record - they cannot
  // describe different songs.
  // ------------------------------------------------------------
  const [displayEntries, setDisplayEntries] = useState(windowEntries);
  const displayEntriesRef = useRef(displayEntries);
  const displayCenterKeyRef = useRef<string | null>(centerEntryKey);
  const liveWindowRef = useRef(windowEntries);
  const liveCenterKeyRef = useRef<string | null>(centerEntryKey);
  // The mirrors are written in a layout effect declared
  // BEFORE the driver effect below, so within any commit
  // they are current before the driver reads them; the
  // driver's animation callbacks read them between commits.
  useLayoutEffect(() => {
    liveWindowRef.current = windowEntries;
    liveCenterKeyRef.current = centerEntryKey;
  });
  const commitDisplay = useCallback(
    (entries: typeof windowEntries, key: string | null) => {
      displayEntriesRef.current = entries;
      displayCenterKeyRef.current = key;
      setDisplayEntries(entries);
    },
    [],
  );
  const slideGenRef = useRef(0);
  const programmaticSlideRef = useRef<{ gen: number; targetKey: string | null } | null>(null);
  const pendingRecenterRef = useRef(false);

  // Recenter without a wrong-cover frame. The offset reset (UI
  // thread) can land a frame after the new window mounts, and
  // for that frame the viewport still looks at slot 2 (or 0) of
  // the NEW window - the next song's cover. So the first commit
  // puts a copy of the center entry in the slot the viewport is
  // looking at; the real window follows two frames later, after
  // the offset is back at zero.
  const recenterCommit = useCallback(
    (live: typeof windowEntries, key: string | null) => {
      const x = artSlideX.value;
      const side = x < -0.5 ? 2 : x > 0.5 ? 0 : -1;
      const center = live[1];
      pendingRecenterRef.current = true;
      if (side < 0 || !center) {
        commitDisplay(live, key);
        return;
      }
      const masked = live.slice();
      masked[side] = { ...center, key: `${center.key}~m` };
      commitDisplay(masked, key);
    },
    [artSlideX, commitDisplay],
  );

  const finishProgrammaticSlide = useCallback(
    (gen: number) => {
      if (slideGenRef.current !== gen) return;
      programmaticSlideRef.current = null;
      // Rotate the display window to the live one; the
      // recenter layout effect below zeroes the offset in
      // that same pre-paint commit and re-runs the driver
      // for any change that landed beyond this slide.
      recenterCommit(liveWindowRef.current, liveCenterKeyRef.current);
    },
    [recenterCommit],
  );

  const absorbOrSlide = useCallback(() => {
    const live = liveWindowRef.current;
    const liveKey = liveCenterKeyRef.current;
    const dispKey = displayCenterKeyRef.current;
    if (liveKey === dispKey) {
      // Same center (a queue rebuild under the same song, a
      // neighbor swap, a change back mid-slide): settle the
      // display on the live window, and stop a programmatic
      // slide whose target is no longer ahead.
      if (programmaticSlideRef.current) {
        programmaticSlideRef.current = null;
        slideGenRef.current++;
        cancelAnimation(artSlideX);
        artSlideX.value = 0;
      }
      if (displayEntriesRef.current !== live) commitDisplay(live, liveKey);
      return;
    }
    if (programmaticSlideRef.current) {
      // A programmatic slide is already carrying the strip
      // toward a new center; let it finish - its completion
      // commits the live window as it stands then.
      return;
    }
    if (Math.abs(artSlideX.value) > 0.5) {
      // A gesture commit (the offset sits at a full stride;
      // the skip fired from that animation's completion) or
      // a finger mid-drag when the engine advanced: the
      // incoming cover is already under the viewport.
      // Absorb, pre-paint, as pass 2 did.
      cancelAnimation(artSlideX);
      // Reset only after the new covers have rendered (the
      // displayEntries layout effect below does it).
      recenterCommit(live, liveKey);
      return;
    }
    const disp = displayEntriesRef.current;
    const dir = liveKey === disp[2]?.key ? -1 : liveKey === disp[0]?.key ? 1 : 0;
    if (dir === 0) {
      // No panel for the new center exists in the strip
      // (far jump, rebuilt queue): cut, pre-paint.
      commitDisplay(live, liveKey);
      return;
    }
    const gen = ++slideGenRef.current;
    programmaticSlideRef.current = { gen, targetKey: liveKey };
    artSlideX.value = withTiming(
      dir * winW,
      { duration: SHEET_TUNING.artSlideDuration },
      (finished) => {
        if (finished) runOnJS(finishProgrammaticSlide)(gen);
      },
    );
  }, [artSlideX, winW, commitDisplay, finishProgrammaticSlide, recenterCommit]);

  // The driver: runs in the commit that publishes a new
  // live center, before that commit paints.
  useLayoutEffect(() => {
    absorbOrSlide();
  }, [centerEntryKey, absorbOrSlide]);

  // The recenter for a completed programmatic slide: the
  // display window has just rotated to the live one, so the
  // offset returns to rest in this same pre-paint commit -
  // the cover that slid in is the cover at rest, with no
  // frame of the old center re-shown. The driver then runs
  // once more: a change that landed beyond the slide chains
  // into its own slide from here.
  useLayoutEffect(() => {
    if (!pendingRecenterRef.current) return;
    pendingRecenterRef.current = false;
    cancelAnimation(artSlideX);
    artSlideX.value = 0;
    // Swap the masked copy for the real window once the offset
    // reset has surely landed (two frames), then re-run the driver.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (displayCenterKeyRef.current === liveCenterKeyRef.current) {
          if (displayEntriesRef.current !== liveWindowRef.current) {
            commitDisplay(liveWindowRef.current, liveCenterKeyRef.current);
          }
        } else {
          absorbOrSlide();
        }
      }),
    );
  }, [displayEntries, artSlideX, absorbOrSlide, commitDisplay]);

  useEffect(() => {
    TrackPlayer.getRepeatMode().then(setRepeatMode).catch(() => {});
    setShuffleOn(isShuffleSnapshotActive());
  }, []);

  // The engine's active track ID (seek verification and the
  // seek hold key off it). Tint sampling no longer lives here:
  // it moved into the URI-keyed cache beside the window
  // derivation above (follow-up pass, item 3).
  const trackId = track?.id ? String(track.id) : undefined;

  // The tint the STATIONARY backdrop should rest at: the
  // DISPLAY center's artwork tint (drag and art fix pass,
  // 2026-12-08 - before this pass it read the LIVE record).
  // The display center is the record whose cover is
  // centered in the strip, so the backdrop's crossfade can
  // only start once the new cover has centered - never
  // before it, never mid-slide - and art and backdrop are
  // keyed to the same record, so they cannot describe
  // different songs (the filmed disagreement: backdrop on
  // the new song, art still on the old one).
  //
  // While the display center's sample is still in flight
  // the target HOLDS (null): the backdrop keeps resting at
  // the previous tint until the sample lands, then
  // crossfades ONCE to the real color. The construction
  // this replaces resolved an uncached URI to the theme
  // base, so a cold change melted to base and then melted
  // AGAIN when the sample landed (the filmed second melt);
  // a failed sample resolves to the base, once (the sampler
  // records failures in tintFailedUris); a track with no
  // artwork rests at the base. (Round-2 item 2a: with the
  // tint strip deleted, there are no per-panel tints
  // anymore; the one backdrop serves every change.)
  const displayCenterTrack = displayEntries[1]?.track;
  const displayArtwork = displayCenterTrack?.artwork;
  const resolvedDisplayTint: string | null = !displayArtwork
    ? baseTintFor(theme)
    : (tintByUri.get(displayArtwork) ??
      (tintFailedUris.has(displayArtwork) ? baseTintFor(theme) : null));

  useEffect(() => {
    if (resolvedDisplayTint === null) {
      // The display center's sample is in flight: hold.
      // Any fade already running keeps its target; the
      // sample landing re-runs this effect with the color.
      return;
    }
    if (resolvedDisplayTint === committedTint) {
      // Already resting at the right tint.
      fadeTargetRef.current = null;
      fadeProgress.value = 0;
      return;
    }
    // Retarget WITHOUT resetting fadeProgress (drag and art
    // fix pass): the old code zeroed the progress on every
    // retarget, snapping the overlay off and exposing the
    // OLD committed tint at full strength before fading
    // again - the filmed revert, and with the uncached-base
    // resolution above guaranteeing two retargets per cold
    // change, the filmed double transition. Now the fade
    // continues from its live value toward the newest
    // target: one melt, no revert. Assigning the new
    // withTiming cancels the old one, whose callback
    // reports finished=false and commits nothing.
    if (fadeTargetRef.current === null && fadeProgress.value >= 1) {
      // At rest with the overlay still up from the fade
      // that just committed (commitFade deliberately does
      // not reset it): the base below already paints this
      // exact color, so zeroing is invisible - it simply
      // re-arms the progress for the new fade. Mid-fade
      // retargets (a target is set) never take this branch.
      fadeProgress.value = 0;
    }
    fadeTargetRef.current = resolvedDisplayTint;
    fadeColor.value = resolvedDisplayTint;
    fadeProgress.value = withTiming(
      1,
      { duration: TINT_FADE_MS, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(commitFade)(resolvedDisplayTint);
      },
    );
  }, [resolvedDisplayTint, committedTint, fadeColor, fadeProgress, commitFade]);

  const fadeStyle = useAnimatedStyle(() => ({
    opacity: fadeProgress.value,
    backgroundColor: fadeColor.value,
  }));

  // ------------------------------------------------------------------
  // VERIFIED SEEK + SEEK HOLD (round-3, item 1; the hold is
  // round-2's, the verification is new).
  //
  // Round-2's seek was fire-and-forget: seekTo, arm a hold,
  // hope. On device the seeks did not land and nothing in
  // the app could tell - the hold simply expired and the
  // display fell back to the pre-seek position, or worse,
  // the engine restarted the stream at 0 and the display
  // followed it there with no record anywhere. Now every
  // seek is VERIFIED: after seekTo, this polls the engine's
  // real position (through the same deadline-guarded poll
  // the progress hook uses) until it lands within
  // SEEK_VERIFY_TOLERANCE of the target, the track changes,
  // a newer seek supersedes it, or SEEK_VERIFY_WINDOW_MS
  // runs out. The display holds the target ONLY while that
  // verification is in flight - a position the engine is
  // verifiably taking. Success releases the hold to live
  // polls; failure releases it to the engine's truth AND
  // writes a journal entry, so a bad seek is a recorded
  // fact in Settings → diagnostics, not a silent shrug.
  // A track change clears the hold - a new track starts at
  // its own position.
  // ------------------------------------------------------------------
  const [seekHold, setSeekHold] = useState<{ trackId: string; position: number } | null>(null);
  const seekHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekSeqRef = useRef(0);
  // The display position/duration: while a verified seek is
  // in flight for THIS track, the display shows the target;
  // otherwise the guarded live polls drive. (Declared here,
  // before handleSeek, which clamps against duration.)
  const holdingSeek = seekHold !== null && seekHold.trackId === trackId;
  const position = holdingSeek ? seekHold.position : rawPosition;
  // The displayed TOTAL is the now-playing RECORD's own
  // duration (pass 2, 2026-12-08 - his publication spec named
  // duration part of the atomic record): the live center
  // track from the store, the same record the text, the pill,
  // and the counter read. The engine progress clock is only
  // the fallback for a record that carries no duration. (The
  // publication pass had this backwards - the record was the
  // fallback and the engine clock won whenever it held a
  // value, so across a change the total could describe the
  // other track: device-verified, Rich Spirit wearing
  // Tonight's 4:00 and Tonight wearing Rich Spirit's 3:22,
  // while the queue listing held the true values.) The
  // ELAPSED position stays on the progress clock, and the
  // seek machinery is untouched - handleSeek merely clamps
  // against this same displayed total, as it always has.
  const duration =
    liveCenterTrack?.duration && liveCenterTrack.duration > 0
      ? liveCenterTrack.duration
      : rawDuration > 0
        ? rawDuration
        : (track?.duration ?? 0);
  const handleSeek = useCallback(
    (seconds: number) => {
      if (!trackId) return;
      const target = Math.min(Math.max(seconds, 0), duration > 0 ? duration : seconds);
      perfCount('seeksIssued');
      const seq = ++seekSeqRef.current;
      const forTrack = trackId;
      setSeekHold({ trackId: forTrack, position: target });
      if (seekHoldTimer.current) clearTimeout(seekHoldTimer.current);
      // Backstop only: the verifier below normally resolves
      // the hold first, one way or the other.
      seekHoldTimer.current = setTimeout(
        () => setSeekHold(null),
        SEEK_VERIFY_WINDOW_MS + 750,
      );
      void (async () => {
        await TrackPlayer.seekTo(target).catch(() => {});
        const deadline = Date.now() + SEEK_VERIFY_WINDOW_MS;
        let landed = false;
        while (Date.now() < deadline) {
          if (seekSeqRef.current !== seq) return; // superseded
          const prog = await pollProgressOnce(600);
          if (seekSeqRef.current !== seq) return;
          // The track moved on mid-verification: this seek's
          // story is over (the track-change effect clears
          // the hold).
          const active = await TrackPlayer.getActiveTrack().catch(() => null);
          if (seekSeqRef.current !== seq) return;
          if (!active || String(active.id) !== forTrack) return;
          if (prog && Math.abs(prog.position - target) <= SEEK_VERIFY_TOLERANCE_S) {
            landed = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
        if (seekSeqRef.current !== seq) return;
        if (landed) {
          perfCount('seeksVerified');
          setSeekHold(null);
        } else {
          perfCount('seeksFailed');
          journalEvent(
            'seek-failed',
            `seek to ${Math.round(target)}s never landed within ${SEEK_VERIFY_WINDOW_MS}ms (track ${forTrack})`,
          );
          setSeekHold(null);
        }
      })();
    },
    [trackId, duration],
  );
  useEffect(() => {
    // A live poll landing near the target is the seek taking:
    // release the hold early and let live polls drive again.
    if (seekHold && Math.abs(rawPosition - seekHold.position) <= SEEK_VERIFY_TOLERANCE_S) {
      setSeekHold(null);
    }
  }, [rawPosition, seekHold]);
  useEffect(() => {
    // Track changed: any hold belongs to the old song.
    setSeekHold(null);
  }, [trackId]);
  useEffect(
    () => () => {
      if (seekHoldTimer.current) clearTimeout(seekHoldTimer.current);
    },
    [],
  );

  // ------------------------------------------------------------------
  // TEXT MELT (publication pass, 2026-12-08 - replaces the
  // round-2 settle controller; the correction pass's
  // stationary-block placement is unchanged).
  //
  // HIS DIRECTIVE: the now-playing record publishes ONCE, by
  // playback ID, and every surface moves in the same commit.
  // The old controller broke that for this one surface BY
  // DESIGN (his round-2 numbers): on a change it held the
  // OLD song's words for textSettleMs (1s) of quiet, faded
  // them out over textFadeMs (0.75s), swapped, and faded
  // back in - so for ~1.75s after every change the
  // stationary block presented the PREVIOUS track's title,
  // artist, and album as current while the art, the format
  // line, and the counter already showed the new song. That
  // is the mismatch window he filmed (Yo Gotti art labeled
  // "Know My Rights"; Mary J. Blige art labeled "ION Want
  // It"). The audit cleared the metadata itself: the new
  // record was in the app the whole time - the controller
  // was simply choosing to keep showing the old one.
  //
  // NOW: the block renders the LIVE center track (declared
  // with the window above) - the same store-derived record
  // the panels and pill read - so the words swap in the very
  // commit the record publishes, on every change path:
  // swipe, button, queue tap, natural advance. The only
  // decoration left is a melt-IN: at the change commit the
  // opacity restarts at 0 and fades to 1 over textFadeMs, so
  // the new words are present from the commit and never
  // preceded by the old song's words at any opacity. A rapid
  // skip run re-triggers the melt per change - the words
  // stay dim while he skips and bloom once he stops. No
  // timers, no quiet hold, no settled/stale track state
  // anywhere in this path.
  // ------------------------------------------------------------------
  const textOpacity = useSharedValue(1);
  const textTrackIdRef = useRef<string | null>(null);

  // The melt trigger: fires in the commit cycle where the
  // live center's ID changes - the same cycle the block
  // re-renders with the new record - and restarts the fade
  // from zero. It is a LAYOUT effect (follow-up pass, item 4
  // - Claude's text blink): as a passive effect it ran after
  // the commit painted, so the new title could sit at full
  // opacity for one frame - the previous melt had left the
  // shared value at 1 - before the fade restarted. Running
  // pre-paint, the opacity is back at zero before the new
  // words can be drawn. The first track this mount does not
  // melt (there is no previous song to melt away from).
  useLayoutEffect(() => {
    if (!liveCenterId) return;
    if (textTrackIdRef.current === null) {
      textTrackIdRef.current = liveCenterId;
      return;
    }
    if (textTrackIdRef.current === liveCenterId) return;
    textTrackIdRef.current = liveCenterId;
    cancelAnimation(textOpacity);
    textOpacity.value = 0;
    textOpacity.value = withTiming(1, {
      duration: SHEET_TUNING.textFadeMs,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [liveCenterId, textOpacity]);

  useEffect(
    () => () => {
      cancelAnimation(textOpacity);
    },
    [textOpacity],
  );

  // The stationary metadata block's opacity - the melt's
  // single output. The block renders the live record
  // directly: there is no second, settled text track.
  const metaTextStyle = useAnimatedStyle(() => ({ opacity: textOpacity.value }));
  const displayTextTrack = liveCenterTrack;

  // Tick once a second while a sleep timer is armed, for the countdown.
  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sleepTimerEndsAt]);

  const flashNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3200);
  }, []);

  const goNext = useCallback(() => void TrackPlayer.skipToNext(), []);
  // Previous is the standard restart rule (>3s in restarts the
  // track), shared with the headset/lock-screen remote - see
  // services/playback-intent.ts.
  const goPrev = useCallback(() => void skipPreviousOrRestart(), []);

  const artSize = playerArtSize(winW, winH);

  // The sliding frame: ONLY the card strip (artwork + metadata)
  // rides the slide transform now, via the memoized
  // SlidingFrame below. The tint backdrop is stationary
  // (round-2 item 2a) — it crossfades in place behind the
  // sliding card instead of traveling with it.

  if (!track) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>Nothing playing. Pick an album from your library.</Text>
        <Pressable onPress={onCollapse} style={styles.backLink}>
          <Text style={styles.backLinkText}>Back to library</Text>
        </Pressable>
      </View>
    );
  }

  const playing = state === State.Playing || state === State.Buffering;
  // Format facts (suffix / bitRate / album) resolve from the
  // preloaded track-meta map BY THE DISPLAY RECORD'S ID
  // (publication pass): the map was filled for every track
  // when the queue was built (services/playback resolveTrack),
  // so this lookup is synchronous and describes the same
  // song the text and art are showing. Actions below
  // (favorite, seek, download) keep the ENGINE track id -
  // they act on what is playing, not on what is displayed.
  const displayTrackId = liveCenterTrack ? String(liveCenterTrack.id) : trackId;
  const meta = getTrackMeta(displayTrackId);
  const formatParts: string[] = [];
  if (meta.suffix) formatParts.push(meta.suffix.toUpperCase());
  if (meta.bitRate) formatParts.push(`${meta.bitRate} kb/s`);
  const formatLine = formatParts.join(' • ');
  const isFavorite = trackId ? favoriteIds.includes(trackId) : false;
  const sleepRemaining =
    sleepTimerEndsAt && sleepTimerEndsAt > now
      ? Math.ceil((sleepTimerEndsAt - now) / 1000)
      : null;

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

  async function toggleShuffle() {
    const next = !shuffleOn;
    await setQueueShuffle(next);
    // The shuffle permuted the engine's upcoming order
    // without a track change: republish the queue store so
    // every surface shows the order the engine now holds
    // (correction pass, item C).
    void syncQueueFromEngine();
    // Show what the engine actually did, not what was asked: a
    // queue with too few upcoming tracks cannot be shuffled, and
    // the snapshot (the source of truth) stays unset in that case.
    const active = isShuffleSnapshotActive();
    setShuffleOn(active);
    if (next && !active) {
      flashNotice('Not enough upcoming tracks to shuffle.');
    } else {
      flashNotice(
        active ? 'Shuffle on — upcoming tracks reshuffled' : 'Shuffle off — order restored',
      );
    }
  }

  async function toggleFavorite() {
    if (!session || !trackId) return;
    try {
      if (isFavorite) {
        await unstarSong(session, trackId);
        setFavoriteIds(favoriteIds.filter((id) => id !== trackId));
      } else {
        await starSong(session, trackId);
        setFavoriteIds([...favoriteIds, trackId]);
      }
    } catch {
      flashNotice('Could not update favorite on the server.');
    }
  }

  async function toggleLyrics() {
    if (lyricsState === 'shown') {
      setLyricsState('idle');
      return;
    }
    if (!session || !track) return;
    setLyricsState('loading');
    const text = await getLyrics(session, track.artist ?? '', track.title ?? '');
    if (text) {
      setLyrics(text);
      setLyricsState('shown');
    } else {
      setLyricsState('empty');
      flashNotice('No lyrics for this track on your server.');
    }
  }

  const songForDownload: Song = {
    id: trackId ?? '',
    title: track.title ?? '',
    artist: track.artist ?? '',
    album: track.album ?? '',
    albumId: meta.albumId,
    duration: track.duration,
    suffix: meta.suffix,
  };

  return (
    <View style={styles.container}>
      {/* The backdrop: ONE stationary, full-screen tint layer
          behind ALL content (round-2 item 2a - his ruling: the
          background fades IN PLACE, it does not move with the
          album art). It paints the COMMITTED tint; the crossfade
          overlay carries the incoming color over it on EVERY
          track change, swipes included, and the shared scrim
          sits on top. The sliding card travels OVER this layer;
          chrome (pill row, seekbar, transport, grab strip)
          renders above it and stays put. */}
      <View pointerEvents="none" style={styles.backdrop}>
        <View style={[styles.backdropBase, { backgroundColor: committedTint }]} />
        <Animated.View style={[styles.tintFadeLayer, fadeStyle]} />
        <View style={styles.panelScrim} />
      </View>

      {/* Header zone — the gestures live here (pill row + sliding
          card), outside the scroll. */}
      <View style={styles.headerZone}>
        <GestureDetector gesture={headerGesture}>
          <View style={styles.topRow} collapsable={false}>
            <View style={styles.pill}>
              <Text style={styles.pillText}>
                Playing {queueTotal > 0 ? queueIndex + 1 : 1} of {queueTotal || 1}
              </Text>
            </View>
            <View style={styles.topActions}>
              <Pressable
                hitSlop={8}
                onPress={() => flashNotice('Casting is not supported yet in Scraftie.')}>
                <Cast size={21} color={theme.textOnTint} />
              </Pressable>
              <Pressable hitSlop={8} onPress={() => setShowOverflow((v) => !v)}>
                <MoreHorizontal size={21} color={theme.textOnTint} />
              </Pressable>
            </View>
          </View>
        </GestureDetector>

        {showOverflow ? (
          <View style={styles.menuWrap}>
            <View style={styles.menu}>
              <View style={styles.menuRow}>
                <Text style={styles.menuLabel}>Download this track</Text>
                {trackId ? <DownloadButton song={songForDownload} /> : null}
              </View>
              {meta.albumId ? (
                <Pressable
                  style={styles.menuRow}
                  onPress={() => {
                    setShowOverflow(false);
                    onCollapse();
                    router.push({ pathname: '/album/[id]', params: { id: meta.albumId! } });
                  }}>
                  <Text style={styles.menuLabel}>Go to album</Text>
                </Pressable>
              ) : null}
              {meta.isLocal ? (
                <Text style={styles.menuNote}>Playing the downloaded copy on this phone.</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* The sliding frame: a three-panel strip (previous /
            current / next) of ARTWORK ONLY (correction pass,
            item A — his ruling: the text shouldn't move with
            the album art), sliding with the horizontal pan over
            the stationary tint backdrop; vertical pans on the
            same surface drag the sheet down to mini or pull the
            queue sheet up. The panels are the DISPLAY window
            KEYED BY ENTRY ID (pass 2's keying; the display
            window itself is the drag and art fix pass's - see
            the slide driver above): each panel element belongs
            to one queue entry for its whole life and only ever
            renders that entry's cover, so when a skip lands and
            the window rotates in the same commit that recenters
            the offset, the panel that slid in IS the panel now
            centered — the same element, carrying the same
            cover, in its new slot. No element is re-purposed
            and no content swap exists after the settle. Before
            the store's first publish lands, the center panel
            falls back to the active track. */}
        <GestureDetector gesture={artGesture}>
          <View
            style={[styles.cardViewport, { width: winW, height: artSize }]}
            collapsable={false}>
            <SlidingFrame slideX={artSlideX} width={winW} style={styles.cardStrip}>
              {displayEntries.map((entry) => (
                <ArtPanel
                  key={entry.key}
                  panelTrack={entry.track}
                  artSize={artSize}
                  width={winW}
                  styles={styles}
                />
              ))}
            </SlidingFrame>
          </View>
        </GestureDetector>

        {/* The metadata: ONE STATIONARY block under the frame
            (correction pass, item A). It never translates -
            it is outside the sliding frame entirely — and it
            renders the LIVE now-playing record, so its words
            swap in the same commit as the art and the pill on
            EVERY track change, swipe or button alike, then
            melt in over textFadeMs (publication pass: the old
            1s quiet hold that kept the previous song's words
            on screen is gone). No frame can show two songs'
            text here: there is exactly one text layer,
            rendering exactly one track - the current one. */}
        <Animated.View style={[styles.metaBlock, metaTextStyle]}>
          <Text style={styles.title} numberOfLines={2}>
            {displayTextTrack?.title ?? ''}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {displayTextTrack?.artist ?? ''}
          </Text>
          <Text style={styles.album} numberOfLines={1}>
            {displayTextTrack?.album ?? ''}
          </Text>
        </Animated.View>
      </View>

      {/* Seekbar + times + format: FIXED CHROME, deliberately
          OUTSIDE the ScrollView - the same footing as the
          header zone's gestures, so the bar's recognizers
          answer to nothing but the finger. The bar itself is
          the 3.0 waveform, restored 2026-12-08 on his order
          after the round-3 continuous line crashed the app on
          touch (see waveform-seekbar.tsx); the line's verified
          seek in handleSeek below is unchanged and now serves
          this bar. */}
      <View style={styles.waveBlock}>
        <WaveformSeekbar
          seed={trackId ?? ''}
          position={position}
          duration={duration}
          onSeek={handleSeek}
        />
        <View style={styles.times}>
          <Text style={styles.time}>{formatDuration(position)}</Text>
          {formatLine ? <Text style={styles.format}>{formatLine}</Text> : <View />}
          <Text style={styles.time}>{formatDuration(duration)}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {/* Metadata lives in the stationary block in the
            header zone (correction pass, item A). What
            remains in the scroll is chrome: transport and
            actions. */}

        {/* Transport */}
        <View style={styles.controls}>
          <Pressable style={styles.control} onPress={goPrev}>
            <SkipBack size={27} color={theme.textOnTint} />
          </Pressable>
          <Pressable style={styles.control} onPress={() => TrackPlayer.seekBy(-10)}>
            <RotateCcw size={25} color={theme.textOnTint} />
            <Text style={styles.seekLabel}>10</Text>
          </Pressable>
          <Pressable
            style={styles.playControl}
            onPress={() => (playing ? userPause() : userPlay())}>
            {playing ? (
              <Pause size={30} color={theme.onAccent} />
            ) : (
              <Play size={30} color={theme.onAccent} />
            )}
          </Pressable>
          <Pressable style={styles.control} onPress={() => TrackPlayer.seekBy(10)}>
            <RotateCw size={25} color={theme.textOnTint} />
            <Text style={styles.seekLabel}>10</Text>
          </Pressable>
          <Pressable style={styles.control} onPress={goNext}>
            <SkipForward size={27} color={theme.textOnTint} />
          </Pressable>
        </View>

        {/* Action row + the panels it expands (sleep / lyrics) + notices.
            Grouped so the vertical distribution never tears a panel
            away from the button that opened it. */}
        <View style={styles.actionsBlock}>
        <View style={styles.actionRow}>
          <Pressable style={styles.action} onPress={cycleRepeat}>
            {repeatMode === RepeatMode.Track ? (
              <Repeat1 size={20} color={theme.amberOnTint} />
            ) : (
              <Repeat
                size={20}
                color={repeatMode !== RepeatMode.Off ? theme.amberOnTint : theme.textSecondaryOnTint}
              />
            )}
            <Text style={styles.actionLabel}>Repeat</Text>
          </Pressable>
          <Pressable style={styles.action} onPress={toggleShuffle}>
            <Shuffle size={20} color={shuffleOn ? theme.amberOnTint : theme.textSecondaryOnTint} />
            <Text style={styles.actionLabel}>Shuffle</Text>
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={() => {
              onCollapse();
              router.push('/radio');
            }}>
            <Radio size={20} color={theme.textSecondaryOnTint} />
            <Text style={styles.actionLabel}>Radio</Text>
          </Pressable>
          <Pressable style={styles.action} onPress={() => setShowSleep((v) => !v)}>
            <Moon size={20} color={sleepTimerEndsAt ? theme.amberOnTint : theme.textSecondaryOnTint} />
            <Text style={styles.actionLabel}>
              {sleepRemaining ? formatDuration(sleepRemaining) : 'Sleep'}
            </Text>
          </Pressable>
          <Pressable style={styles.action} onPress={toggleFavorite}>
            <Heart
              size={20}
              color={isFavorite ? theme.amberOnTint : theme.textSecondaryOnTint}
              fill={isFavorite ? theme.amberOnTint : 'transparent'}
            />
            <Text style={styles.actionLabel}>Favorite</Text>
          </Pressable>
          <Pressable style={styles.action} onPress={toggleLyrics}>
            {lyricsState === 'loading' ? (
              <ActivityIndicator size="small" color={theme.amberOnTint} />
            ) : (
              <ListMusic
                size={20}
                color={lyricsState === 'shown' ? theme.amberOnTint : theme.textSecondaryOnTint}
              />
            )}
            <Text style={styles.actionLabel}>Lyrics</Text>
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={() =>
              flashNotice('No equalizer yet — playback uses your device output as-is.')
            }>
            <AudioLines size={20} color={theme.textSecondaryOnTint} />
            <Text style={styles.actionLabel}>EQ</Text>
          </Pressable>
        </View>

        {showSleep ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Sleep timer</Text>
            <View style={styles.chipRow}>
              {SLEEP_OPTIONS.map((m) => (
                <Pressable
                  key={m}
                  style={styles.chip}
                  onPress={() => {
                    setSleepTimer(m);
                    setShowSleep(false);
                    flashNotice(`Sleep timer set — playback pauses in ${m} min.`);
                  }}>
                  <Text style={styles.chipText}>{m} min</Text>
                </Pressable>
              ))}
              {sleepTimerEndsAt ? (
                <Pressable
                  style={styles.chip}
                  onPress={() => {
                    cancelSleepTimer();
                    setShowSleep(false);
                  }}>
                  <Text style={styles.chipText}>Turn off</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {lyricsState === 'shown' && lyrics ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Lyrics</Text>
            <Text style={styles.lyrics}>{lyrics}</Text>
          </View>
        ) : null}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </View>
      </ScrollView>

      {/* Queue grab strip — drag up (tracked) or tap to raise the queue sheet. */}
      <GestureDetector gesture={queuePullGesture}>
        <View style={styles.queueStrip} collapsable={false}>
          <Pressable style={styles.queueStripInner} onPress={onOpenQueue}>
            <ChevronUp size={18} color={theme.amberOnTint} />
            <ListMusic size={17} color={theme.amberOnTint} />
            <Text style={styles.queueStripText}>Up next</Text>
          </Pressable>
        </View>
      </GestureDetector>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: t.background },
  // The frame's backdrop strip: absolute, full height, three
  // full-width tinted panels in a row, transformed by the shared
  // slide style. Rendered first, so every other element (chrome
  // included) sits above the moving tint.
  // The stationary backdrop (round-2 item 2a): one full-screen
  // layer — committed tint base, crossfade overlay, scrim.
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  backdropBase: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // The crossfade's incoming-color layer: fills the center tint
  // panel, UNDER the shared scrim (so the incoming tint is
  // scrimmed identically to the committed one at every step of
  // the melt — no brightness step when the fade commits).
  tintFadeLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  panelScrim: { flex: 1, backgroundColor: 'rgba(10,9,8,0.45)' },
  headerZone: { paddingTop: 52 },
  scroll: { flex: 1, width: '100%' },
  // flexGrow + space-between: when the content is shorter than the
  // sheet (the common case), the groups spread across the full
  // height instead of stacking at the top over a dead void; when
  // panels expand past the height, the container grows and scrolls
  // as before, with the groups' own margins as minimum gaps.
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 16,
    alignItems: 'center',
  },
  waveBlock: { width: '100%', paddingHorizontal: 20 },
  // The stationary metadata block under the sliding frame:
  // fixed height (PANEL_META_HEIGHT) so the layout below it
  // never shifts whatever the title lengths; text flows from
  // the top, centered.
  metaBlock: { width: '100%', height: PANEL_META_HEIGHT, alignItems: 'center', paddingHorizontal: 20 },
  actionsBlock: { width: '100%' },
  center: {
    flex: 1,
    backgroundColor: t.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  hint: { color: t.textSecondary, fontSize: 15, textAlign: 'center' },
  backLink: { padding: 8 },
  backLinkText: { color: t.amber, fontSize: 15, fontWeight: '600' },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
    paddingHorizontal: 20,
  },
  pill: {
    borderWidth: 1,
    borderColor: t.borderOnTint,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  pillText: { color: t.amberOnTint, fontSize: 12, fontWeight: '600' },
  topActions: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  menuWrap: { width: '100%', paddingHorizontal: 20 },
  menu: {
    width: '100%',
    backgroundColor: t.backgroundElement,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border,
    padding: 12,
    marginBottom: 14,
    gap: 6,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  menuLabel: { color: t.text, fontSize: 14, fontWeight: '500' },
  menuNote: { color: t.textFaint, fontSize: 12 },
  // The viewport clips the sliding frame to one full-width
  // panel; its size is set inline (sheet width × art + metadata)
  // from the window dimensions.
  cardViewport: { overflow: 'hidden' },
  cardStrip: { flexDirection: 'row' },
  // One track surface: artwork centered over its metadata block,
  // full sheet width so the frame reads as the screen itself.
  cardPanel: { alignItems: 'center' },
  panelArt: { borderRadius: 18, backgroundColor: t.backgroundElement },
  times: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  // Everything from here to the action row renders directly over
  // the (always dark) tinted backdrop, so it reads the on-tint
  // tokens — light warm tones in EVERY theme (fix pass, item 3).
  // Under the light theme the palette's own text tokens are deep
  // ink for ivory grounds and were illegible over the tint.
  time: { color: t.textSecondaryOnTint, fontSize: 12 },
  format: { color: t.textFaintOnTint, fontSize: 12 },
  title: { color: t.textOnTint, fontSize: 23, fontWeight: '700', textAlign: 'center', marginTop: 14 },
  artist: { color: t.amberOnTint, fontSize: 17, marginTop: 5, textAlign: 'center' },
  album: { color: t.textSecondaryOnTint, fontSize: 14, marginTop: 2, textAlign: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 22 },
  control: { padding: 8, alignItems: 'center' },
  seekLabel: { color: t.textSecondaryOnTint, fontSize: 9, marginTop: -3 },
  playControl: {
    backgroundColor: t.amber,
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 26 },
  action: { alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  actionLabel: { color: t.textFaintOnTint, fontSize: 10 },
  panel: {
    width: '100%',
    backgroundColor: t.backgroundElement,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border,
    padding: 14,
    marginTop: 18,
  },
  panelTitle: { color: t.text, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: t.backgroundSelected,
    borderWidth: 1,
    borderColor: t.border,
  },
  chipText: { color: t.text, fontSize: 13, fontWeight: '600' },
  lyrics: { color: t.textSecondary, fontSize: 14, lineHeight: 21 },
  notice: { color: t.amberOnTint, fontSize: 13, textAlign: 'center', marginTop: 16 },
  queueStrip: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: t.borderOnTint,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  queueStripInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    // 28 top + ~18 content + 28 bottom + the strip's top border
    // ≈ 75px total touch height. The extra ~28px is half the height
    // of the collapse row that used to sit above this strip (chevron
    // + "Drag down to collapse", ≈60px with its margin — removed
    // 2026-11-28 at his direction, directions and tap fallback
    // gone). A taller grab target whose pull effectively starts
    // higher on the screen, clear of Android's bottom-edge system
    // gesture zone — big fingers, fewer accidental Home swipes.
    paddingVertical: 28,
  },
  queueStripText: { color: t.amberOnTint, fontSize: 13, fontWeight: '600' },
});
