import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';
import TrackPlayer, {
  Event,
  RepeatMode,
  useTrackPlayerEvents,
} from 'react-native-track-player';

import { MiniPlayer } from '@/components/mini-player';
import { PlayerContent } from '@/components/player-content';
import { QueueContent } from '@/components/queue-content';
import { getQueueShared } from '@/services/playback';
import { commitNowPlayingById, syncQueueFromEngine } from '@/player/queuing';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/store/use-store';

/**
 * SHEET TUNING — every snap threshold, fling velocity, and the
 * spring live here, in one place, so the feel can be adjusted after
 * device testing without hunting through gesture code.
 * Ratios are fractions of the full sheet travel (screen height).
 */
export const SHEET_TUNING = {
  /** Player sheet: a downward drag released past this fraction of
   *  the screen height settles closed into the mini player. */
  playerCloseRatio: 0.35,
  /** Player sheet: a downward fling faster than this (px/s) closes
   *  it even if the distance threshold wasn't reached. */
  playerCloseVelocity: 500,
  /** Queue sheet: an upward pull released past this fraction
   *  completes opening; below it the sheet springs back down. */
  queueOpenRatio: 0.3,
  /** Queue sheet: a downward drag released past this fraction
   *  dismisses it; below it the sheet springs back up. */
  queueCloseRatio: 0.3,
  /** Queue sheet: fling velocity (px/s, either direction) that
   *  completes the motion regardless of distance. */
  queueFlingVelocity: 500,
  /** Album art: horizontal travel (px) that counts as a track skip. */
  artSkipDistance: 48,
  /** Album art slide: how long (ms) the slide takes to complete
   *  into the skip after a committed release. */
  artSlideDuration: 200,
  /** Album art slide: at a queue boundary (no neighbor in the drag
   *  direction) the art follows the finger at this fraction of the
   *  travel — a rubber band, never a void and never a wrap. */
  artBoundaryResistance: 0.3,
  /** Shared settle spring for every sheet motion. */
  spring: { damping: 26, stiffness: 240, mass: 1 },
  /** RETIRED by the publication pass (2026-12-08): the
   *  quiet-hold that used to delay the player text fade until
   *  changes had been quiet this long (his round-2 design).
   *  On device it held the PREVIOUS song's words as the
   *  player's text for a second or more after every change
   *  while the art already showed the new song - the
   *  art/text mismatch window. The text now commits with the
   *  now-playing record and only melts IN (textFadeMs); this
   *  constant has no remaining consumer and is kept only so
   *  the history of the tuning stays readable. */
  textSettleMs: 1000,
  /** Player metadata text fade: the new song's words melt
   *  in over this long, STARTING at the track-change commit
   *  (publication pass - previously the duration of each leg
   *  of an out/in fade that began after textSettleMs of
   *  quiet). 0.75s per his original ruling, slow enough to
   *  be seen. Text only: never the artwork, never the
   *  background. */
  textFadeMs: 750,
} as const;

const T = SHEET_TUNING;

/**
 * PlayerSheet — the Symfonium-style sheet stack that replaces the
 * old /player and /queue navigation routes.
 *
 * Rendered once in the root layout where MiniPlayer used to sit. It
 * renders, in order:
 *   1. the mini player bar (in flow — the sheets' collapsed state),
 *   2. the player sheet (absolute, finger-tracked translateY),
 *   3. the queue sheet (absolute, stacked on top of the player).
 *
 * Rest state ('mini' | 'player' | 'queue') lives in the zustand
 * store; live drag positions live in the Reanimated shared values
 * below. Gestures write the shared values directly while tracking,
 * and on release they commit the new rest state via the store —
 * the effect below then springs the sheets to that state's rest
 * positions. Non-gesture triggers (taps, route stubs, Android back)
 * only touch the store and let the same effect animate.
 */
export function PlayerSheet() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { width: screenW, height: screenH } = useWindowDimensions();
  const sheet = useStore((s) => s.sheet);
  const queueReturn = useStore((s) => s.queueReturn);
  const openPlayer = useStore((s) => s.openPlayer);
  const openQueue = useStore((s) => s.openQueue);
  const closeQueue = useStore((s) => s.closeQueue);
  const collapseToMini = useStore((s) => s.collapseToMini);

  // 0 = sheet fully open; screenH = sheet parked below the screen.
  const playerY = useSharedValue(screenH);
  const queueY = useSharedValue(screenH);

  // Queue-list remount counter (fix pass, 2026-12-08). The
  // copied Jellify queue's drag library (react-native-drax)
  // measures its provider root's on-screen position exactly
  // ONCE, in the root's onLayout, and positions the floating
  // dragged row from that measure for the life of the mount.
  // onLayout does not refire when an ancestor's transform
  // changes, and the provider lives inside this sheet, whose
  // translateY is parked a full screen down or mid-spring at
  // the moment the provider first mounts (it mounts when the
  // queue first populates, unrelated to the sheet opening).
  // Any transform present at that single capture is baked
  // into every drag as a constant offset (device verdict:
  // the row floated ~3 rows above the finger). The counter
  // bumps when the queue sheet's open spring SETTLES - the
  // effect below attaches the callback - and QueueContent
  // keys the list by it, so the provider remounts and
  // re-measures with the sheet at rest in the open position
  // before any drag can start.
  const [queueOpenEpoch, setQueueOpenEpoch] = useState(0);
  const bumpQueueOpenEpoch = useCallback(() => {
    // The spring may finish after the sheet has already been
    // dismissed again; only a still-open queue needs the
    // remount.
    if (useStore.getState().sheet === 'queue') {
      setQueueOpenEpoch((e) => e + 1);
    }
  }, []);

  // Track-card slide state (the Symfonium-style swipe-to-skip,
  // 2026-12-07; full-frame rework 2026-12-08): artSlideX is the
  // finger's horizontal travel, read by PlayerContent's sliding
  // frame (tint strip + card strip, both full sheet width); the
  // has* values tell the pan worklet whether a neighbor exists in
  // each direction so a boundary drag rubber-bands instead of
  // sliding into a void; artSkipCommitted marks a release that is
  // animating into a skip (its onFinalize must not spring the
  // slide back); artSlideLocked is the exactly-once guard — set
  // the moment a slide commits, cleared when the resulting track
  // change has been absorbed (PlayerContent's queue refresh, or
  // the track-change listener below). While it is set, pan
  // updates/ends are ignored, so a gesture that begins during the
  // settle animation cannot queue a second skip.
  const artSlideX = useSharedValue(0);
  const hasPrevTrack = useSharedValue(false);
  const hasNextTrack = useSharedValue(false);
  const artSkipCommitted = useSharedValue(false);
  const artSlideLocked = useSharedValue(false);
  // One panel's width — the slide's stride. Since the 2026-12-08
  // rework the FRAME is the moving unit: each panel is a complete
  // full-width player surface, so the stride is the sheet width.
  const artStride = screenW;

  const refreshArtBounds = useCallback(async () => {
    try {
      const [queue, idx, repeat] = await Promise.all([
        getQueueShared(),
        TrackPlayer.getActiveTrackIndex(),
        TrackPlayer.getRepeatMode(),
      ]);
      const i = idx ?? -1;
      // Mirror the raw skip's boundaries: with repeat-queue the
      // engine wraps at both ends, so both neighbors "exist".
      const wraps = repeat === RepeatMode.Queue && queue.length > 1;
      hasPrevTrack.value = i > 0 || wraps;
      hasNextTrack.value = (i >= 0 && i < queue.length - 1) || wraps;
    } catch {
      // Engine not ready yet; leave the last known bounds.
    }
  }, [hasPrevTrack, hasNextTrack]);

  useEffect(() => {
    void refreshArtBounds();
    // The queue store's first publish: this sheet is always
    // mounted, so its listener is the central trigger that
    // keeps the single publication (the copied Jellify store,
    // stores/player/queue.ts) current for every surface.
    void syncQueueFromEngine();
  }, [refreshArtBounds]);

  useTrackPlayerEvents([Event.PlaybackActiveTrackChanged], (event) => {
    // Publication pass (2026-12-08): the event itself
    // carries the new track - commit the now-playing index
    // SYNCHRONOUSLY from its playback ID against the queue
    // the store already holds, in this same tick, so every
    // surface (player, mini player, pinned bar, queue)
    // publishes the new song in one commit. The engine sync
    // below remains as the reconciler (queue-array drift,
    // queues the store does not hold yet); it no longer sits
    // on the critical path of a track change.
    // Follow-up pass (item 7): the event's index goes along
    // as the anchor hint, so a duplicated song anchors the
    // copy that is actually playing, not the first copy.
    commitNowPlayingById(event.track ? String(event.track.id) : undefined, event.index);
    void refreshArtBounds();
    void syncQueueFromEngine();
    // The committed slide's skip has landed and the panels are
    // being re-derived (PlayerContent's listener does the same
    // clear when it resets the offset) — the slide is settled, so
    // the next gesture may commit again.
    artSlideLocked.value = false;
  });

  // Animate to rest positions whenever the committed state changes
  // (covers taps, route stubs, back button, and gesture commits —
  // re-springing to the position a gesture already settled on is a
  // no-op, so the two drivers never fight).
  useEffect(() => {
    if (sheet === 'player') {
      playerY.value = withSpring(0, T.spring);
      queueY.value = withSpring(screenH, T.spring);
    } else if (sheet === 'queue') {
      // The completion callback drives the queue-list
      // remount described at queueOpenEpoch above: when this
      // spring lands, the sheet is at rest open and the list
      // re-measures there. An interrupted spring reports
      // finished=false and bumps nothing.
      queueY.value = withSpring(0, T.spring, (finished) => {
        if (finished) runOnJS(bumpQueueOpenEpoch)();
      });
      if (queueReturn === 'player') {
        playerY.value = withSpring(0, T.spring);
      }
    } else {
      playerY.value = withSpring(screenH, T.spring);
      queueY.value = withSpring(screenH, T.spring);
    }
  }, [sheet, queueReturn, screenH, playerY, queueY, bumpQueueOpenEpoch]);

  // Android back: queue → whatever is beneath it, player → mini.
  // Only registered while a sheet is up; otherwise navigation's own
  // back handling falls through untouched.
  useEffect(() => {
    if (sheet === 'mini') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const current = useStore.getState().sheet;
      if (current === 'queue') {
        closeQueue();
        return true;
      }
      if (current === 'player') {
        collapseToMini();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [sheet, closeQueue, collapseToMini]);

  const goNext = useCallback(() => void TrackPlayer.skipToNext(), []);
  const goPrev = useCallback(() => void TrackPlayer.skipToPrevious(), []);

  /**
   * The slide's one and only skip entry point (called from the
   * completion animation's callback, exactly once per committed
   * gesture — the lock guarantees no second caller). Fires the
   * raw skip, then arms a safety release: if the track-change
   * event somehow never lands (engine no-op), the lock clears
   * and the frame resets instead of wedging the slide forever.
   * The timeout is a no-op when the normal path already unlocked.
   */
  // Commit generation (drag and art fix pass, 2026-12-08):
  // each commitArtSkip call takes the next number, and its
  // safety timeout may only act while it is still the LATEST
  // commit. Without the guard, a first skip's timeout could
  // fire during a second skip committed within the same
  // 900ms (rapid swipe-skipping - his documented use),
  // read the second skip's lock as its own, zero the offset
  // mid-animation - cancelling the second slide's completion
  // callback, so the second skip never fired at all - and
  // clear the lock under it. The timeout's contract is "MY
  // skip's event never landed", and the generation is what
  // makes "my" checkable.
  const artCommitGenRef = useRef(0);
  const commitArtSkip = useCallback(
    (wantNext: boolean) => {
      const gen = ++artCommitGenRef.current;
      if (wantNext) goNext();
      else goPrev();
      setTimeout(() => {
        if (gen === artCommitGenRef.current && artSlideLocked.value) {
          artSlideLocked.value = false;
          artSlideX.value = 0;
        }
      }, 900);
    },
    [goNext, goPrev, artSlideLocked, artSlideX],
  );

  /**
   * Vertical drag that moves the PLAYER sheet with the finger
   * (downward only — that is the sheet's one travel direction).
   * Used on the player header zone, and raced against the
   * horizontal skip pan on the album art. Fresh instance per call
   * site: a gesture object belongs to one detector.
   */
  const makePlayerDragPan = () =>
    Gesture.Pan()
      .activeOffsetY(10)
      .failOffsetX([-12, 12])
      .onUpdate((e) => {
        playerY.value = Math.max(0, Math.min(screenH, e.translationY));
      })
      .onEnd((e) => {
        if (e.translationY > screenH * T.playerCloseRatio || e.velocityY > T.playerCloseVelocity) {
          playerY.value = withSpring(screenH, T.spring);
          runOnJS(collapseToMini)();
        } else {
          playerY.value = withSpring(0, T.spring);
        }
      });

  /**
   * Horizontal pan on the track card: the slide-to-skip. The
   * whole frame (rendered by PlayerContent: tint + art + title +
   * artist, one full-width surface per track) tracks the finger
   * 1:1 via artSlideX, with the neighbor's complete surface
   * sliding in beside the current one; past artSkipDistance on
   * release, the slide completes into the raw skip (via
   * commitArtSkip — this gesture always changes track, so it does
   * NOT take the transport button's restart rule; see
   * playback-intent.ts). Below the threshold, or toward a queue
   * boundary that has no neighbor, it springs/rubber-bands back.
   * Exactly-once: committing sets artSlideLocked, and every entry
   * point of this pan checks the lock first — a gesture that
   * begins (or is still in flight) while a committed slide is
   * settling writes nothing and commits nothing.
   */
  const makeArtSkipPan = () =>
    Gesture.Pan()
      .activeOffsetX([-14, 14])
      .failOffsetY([-16, 16])
      .onUpdate((e) => {
        if (artSlideLocked.value) return;
        const dx = e.translationX;
        const blocked = (dx > 0 && !hasPrevTrack.value) || (dx < 0 && !hasNextTrack.value);
        artSlideX.value = blocked ? dx * T.artBoundaryResistance : dx;
      })
      .onEnd((e) => {
        if (artSlideLocked.value) return;
        const dx = e.translationX;
        const wantNext = dx < 0;
        const canSkip = wantNext ? hasNextTrack.value : hasPrevTrack.value;
        if (Math.abs(dx) > T.artSkipDistance && canSkip) {
          artSkipCommitted.value = true;
          artSlideLocked.value = true;
          artSlideX.value = withTiming(wantNext ? -artStride : artStride, {
            duration: T.artSlideDuration,
          }, (finished) => {
            if (finished) {
              runOnJS(commitArtSkip)(wantNext);
            }
          });
        } else {
          artSlideX.value = withSpring(0, T.spring);
        }
      })
      .onFinalize(() => {
        // While a committed slide is settling, the completion
        // animation owns artSlideX — a cancelled/losing pan must
        // not spring it home or clear the lock.
        if (!artSkipCommitted.value && !artSlideLocked.value) {
          artSlideX.value = withSpring(0, T.spring);
        }
        artSkipCommitted.value = false;
      });

  /**
   * Vertical pan on the track card — one axis, two outcomes, the
   * Symfonium reach (2026-12-08): drag DOWN collapses the player
   * to the mini bar (the sheet's original travel), drag UP raises
   * the QUEUE sheet with the finger, exactly like the bottom grab
   * strip's pull. The card lives in the header zone, outside the
   * ScrollView, so no scroll arbitration is needed here: on this
   * surface the vertical pan always wins its axis (and races the
   * horizontal slide — first activation claims the gesture).
   * Released short of either threshold, both sheets spring back
   * to the open-player rest position.
   */
  const makeCardVerticalPan = () =>
    Gesture.Pan()
      .activeOffsetY([-10, 10])
      .failOffsetX([-12, 12])
      .onUpdate((e) => {
        const dy = e.translationY;
        if (dy >= 0) {
          playerY.value = Math.max(0, Math.min(screenH, dy));
          queueY.value = screenH;
        } else {
          queueY.value = Math.max(0, Math.min(screenH, screenH + dy));
          playerY.value = 0;
        }
      })
      .onEnd((e) => {
        const dy = e.translationY;
        if (dy > 0 && (dy > screenH * T.playerCloseRatio || e.velocityY > T.playerCloseVelocity)) {
          playerY.value = withSpring(screenH, T.spring);
          runOnJS(collapseToMini)();
        } else if (dy < 0 && (-dy > screenH * T.queueOpenRatio || e.velocityY < -T.queueFlingVelocity)) {
          queueY.value = withSpring(0, T.spring);
          runOnJS(openQueue)();
        } else {
          playerY.value = withSpring(0, T.spring);
          queueY.value = withSpring(screenH, T.spring);
        }
      });

  // The composed art gesture is MEMOIZED (drag and art fix
  // pass, 2026-12-08). It used to be rebuilt on every render
  // of this sheet - and this sheet re-renders on store
  // changes - so the GestureDetector on the track card
  // received a fresh gesture object mid-flight whenever a
  // render landed during a swipe, orphaning the in-flight
  // pan's ownership of the slide. The factories close only
  // over shared values and stable store actions, so the
  // composition only needs rebuilding when the screen
  // dimensions (its thresholds and stride) change.
  const artGesture = useMemo(
    // The factories close over shared values, whose .value
    // reads happen inside worklets at gesture time, never
    // during this call; the react-hooks/refs rule reads the
    // closures as render-time ref access, which they are
    // not. The unmemoized call this replaced was not
    // flagged only because it sat outside a hook.
    // eslint-disable-next-line react-hooks/refs
    () => Gesture.Race(makeArtSkipPan(), makeCardVerticalPan()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screenW, screenH],
  );
  const headerGesture = makePlayerDragPan();

  /**
   * Upward pull that raises the QUEUE sheet with the finger. One
   * behavior, two call sites (mini bar, player sheet's grab strip) —
   * hence a factory: each detector needs its own gesture instance.
   */
  const makeQueuePullPan = () =>
    Gesture.Pan()
      .activeOffsetY(-10)
      .failOffsetX([-14, 14])
      .onUpdate((e) => {
        queueY.value = Math.max(0, Math.min(screenH, screenH + e.translationY));
      })
      .onEnd((e) => {
        if (-e.translationY > screenH * T.queueOpenRatio || e.velocityY < -T.queueFlingVelocity) {
          queueY.value = withSpring(0, T.spring);
          runOnJS(openQueue)();
        } else {
          queueY.value = withSpring(screenH, T.spring);
        }
      });

  const miniQueueGesture = makeQueuePullPan();
  const playerQueueGesture = makeQueuePullPan();

  /** Downward drag on the queue header that dismisses the sheet. */
  const queueDismissPan = Gesture.Pan()
    .activeOffsetY(10)
    .failOffsetX([-12, 12])
    .onUpdate((e) => {
      queueY.value = Math.max(0, Math.min(screenH, e.translationY));
    })
    .onEnd((e) => {
      if (e.translationY > screenH * T.queueCloseRatio || e.velocityY > T.queueFlingVelocity) {
        queueY.value = withSpring(screenH, T.spring);
        runOnJS(closeQueue)();
      } else {
        queueY.value = withSpring(0, T.spring);
      }
    });

  const playerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: playerY.value }],
  }));
  const queueStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: queueY.value }],
  }));

  return (
    <>
      <MiniPlayer onExpand={openPlayer} queueGesture={miniQueueGesture} />

      <Animated.View
        style={[styles.sheet, styles.playerSheet, playerStyle]}
        pointerEvents={sheet === 'player' ? 'auto' : 'none'}>
        <PlayerContent
          onCollapse={collapseToMini}
          onOpenQueue={openQueue}
          artGesture={artGesture}
          artSlideX={artSlideX}
          artSlideLocked={artSlideLocked}
          headerGesture={headerGesture}
          queuePullGesture={playerQueueGesture}
        />
      </Animated.View>

      <Animated.View
        style={[styles.sheet, styles.queueSheet, queueStyle]}
        pointerEvents={sheet === 'queue' ? 'auto' : 'none'}>
        <QueueContent
          onClose={closeQueue}
          onOpenPlayer={openPlayer}
          headerGesture={queueDismissPan}
          listEpoch={queueOpenEpoch}
        />
      </Animated.View>
    </>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  sheet: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  // Below the drawer (zIndex 50) and the left-edge drawer strip
  // (40): both stay reachable over the sheets, as overlays do.
  playerSheet: { zIndex: 30 },
  // Opaque themed surface so the queue reads as a sheet sliding
  // over the (art-tinted) player beneath it.
  queueSheet: { zIndex: 35, backgroundColor: t.background },
});
