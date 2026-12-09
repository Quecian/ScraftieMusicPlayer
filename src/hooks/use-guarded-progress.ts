import { useEffect, useRef, useState } from 'react';
import TrackPlayer, { useActiveTrack } from 'react-native-track-player';

import { perfCount } from '@/services/perf-counters';

export interface GuardedProgress {
  position: number;
  duration: number;
  buffered: number;
}

const ZERO: GuardedProgress = { position: 0, duration: 0, buffered: 0 };

/**
 * One getProgress() call with a hard deadline (round-3).
 * The poll loop below - and the seek verifier in
 * player-content - both read progress through this, so a
 * native call that never settles (the player busy mid-seek
 * or mid-track-change) is ABANDONED, never awaited forever.
 * Returns null on timeout or error.
 */
export async function pollProgressOnce(timeoutMs = 1200): Promise<GuardedProgress | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      TrackPlayer.getProgress(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (result === null) {
      // The deadline won the race: the native call may still
      // settle later, but nobody is waiting on it anymore.
      perfCount('progressPollTimeouts');
    }
    return result;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Playback progress that can never publish a stale value
 * (round-2 fix pass, 2026-12-08 - Items Zero + 2b/2d).
 *
 * RNTP's own useProgress polls getProgress() with no identity
 * guard: a poll that starts before a track change (or a seek)
 * and resolves after it publishes the OLD track's position -
 * the new song wearing the old song's clock for a beat, and the
 * seekbar snapping back to the pre-seek position ("does not
 * hold"). The window stretches with bridge latency, which is
 * exactly when the 500-track queue fetches are crowding it.
 *
 * This hook polls the same way but stamps each poll with the
 * active track's ID before awaiting and DISCARDS the result if
 * the track changed underneath it. On a track change it resets
 * immediately to position 0 with the new track's own duration
 * (known synchronously from the track object), so a consumer's
 * display is always either the current track's real progress
 * or an honest zero - never another track's.
 */
export function useGuardedProgress(updateInterval = 500): GuardedProgress {
  const track = useActiveTrack();
  const trackId = track?.id != null ? String(track.id) : null;
  const trackDuration = track?.duration ?? 0;
  const [progress, setProgress] = useState<GuardedProgress>(ZERO);

  const trackIdRef = useRef(trackId);
  const durationRef = useRef(trackDuration);
  // Keep the refs current from an effect (never during
  // render); declared before the reset effect below so the
  // reset reads the NEW track's duration, not the old one's.
  useEffect(() => {
    trackIdRef.current = trackId;
    durationRef.current = trackDuration;
  });

  // A new track starts at zero, with its own duration - publish
  // that in the same commit the track itself lands, not a poll
  // later.
  useEffect(() => {
    setProgress({ position: 0, duration: durationRef.current, buffered: 0 });
  }, [trackId]);

  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      while (mounted) {
        const idAtStart = trackIdRef.current;
        // ROUND-3 LIVENESS FIX: every poll goes through
        // pollProgressOnce, which abandons a getProgress call
        // that has not settled within its deadline. The old
        // loop awaited getProgress() bare: one call that never
        // settled (the native player busy inside a seek or a
        // track transition) stalled the loop FOREVER, and the
        // position display froze on whatever it last published
        // - after a track change, the reset's honest 0:00 -
        // while the engine played on. That is the frame-
        // verified frozen clock (0:00 for 4+ seconds with the
        // transport showing playing). Now a hung poll costs
        // one deadline, and the loop polls on.
        const next = await pollProgressOnce();
        if (!mounted) return;
        // The track changed while this poll was in flight -
        // the numbers belong to the old track. Drop them.
        if (next && trackIdRef.current === idAtStart) {
          setProgress((prev) =>
            prev.position === next.position &&
            prev.duration === next.duration &&
            prev.buffered === next.buffered
              ? prev
              : {
                  position: next.position,
                  duration: next.duration,
                  buffered: next.buffered,
                },
          );
        }
        await new Promise((resolve) => setTimeout(resolve, updateInterval));
      }
    };
    void poll();
    return () => {
      mounted = false;
    };
  }, [updateInterval]);

  return progress;
}
