import TrackPlayer from 'react-native-track-player';

import { journalEvent } from '@/services/playback-journal';

/**
 * Playback intent + volume bookkeeping — the single source of truth
 * for WHY the player is paused and WHAT its volume should be,
 * shared by the background playback service and every UI play/pause
 * control. Dependency-light on purpose (TrackPlayer only): the
 * playback service can run in a headless context.
 *
 * INTENT. `intent` is what the USER last asked for: 'playing' or
 * 'paused'. Every deliberate play/pause in the app (UI toggles,
 * lock-screen / headset remote events, starting a queue or a radio
 * station, the sleep timer firing) records itself here via the
 * userPlay / userPause helpers. Interruption handling in the
 * playback service reads intent but only ever SETS it in one place:
 * a pause-class interruption converts intent to 'paused' (user
 * ruling, 2026-12-07 — content interruptions never auto-resume, so
 * after one, the app behaves exactly as if the user had paused).
 * That conversion is what guarantees no regain path, duck cycle,
 * or watchdog can resurrect playback the user didn't ask for.
 *
 * VOLUME. The app never changes volume for any other reason than
 * interruption fades (see playback-service.ts), and this module
 * tracks the BASE volume — the last value handed to
 * TrackPlayer.setVolume. Tracking it matters because the native
 * side (KotlinAudio, under react-native-track-player) applies its
 * own 0.5 duck multiplier on top of the base during navigation
 * ducks: the effective output is base × multiplier, getVolume()
 * reads the effective value, and setVolume() writes base ×
 * multiplier. Reading the volume back mid-duck and treating it as
 * the base compounds the multiplier across cycles — one of the
 * ways repeated interruptions could wedge the output silent
 * (BACKLOG item 3). All fades here therefore work from the tracked
 * base and take the caller's word for the multiplier in effect.
 *
 * Every deliberate play goes through userPlay, which restores the
 * base volume to full before starting: a manual resume after any
 * interruption sequence always starts clean and full, never silent
 * and never double-faded.
 */

export type PlaybackIntent = 'playing' | 'paused';

/** Every interruption fade (down, out, and back up) lasts this long. */
export const VOLUME_FADE_MS = 500;
const RAMP_STEP_MS = 25;

let intent: PlaybackIntent = 'paused';

export function getPlaybackIntent(): PlaybackIntent {
  return intent;
}

function noteUserPlay(): void {
  if (intent !== 'playing') {
    intent = 'playing';
    journalEvent('intent', '-> playing');
  }
}

/** The user (or a user-armed feature like the sleep timer) asked for a pause. */
export function noteUserPause(): void {
  if (intent !== 'paused') {
    intent = 'paused';
    journalEvent('intent', '-> paused');
  }
}

// ---------------------------------------------------------------------------
// Volume ramp — one ramp at a time, ever. Starting a ramp (or calling
// any cancel/reset) supersedes the running one: its promise settles
// false so an awaiting caller knows it no longer owns the player and
// must not act on the ramp's behalf (e.g. must not pause after a
// fade-out the user interrupted by pressing play).
//
// BACKGROUND WARNING (root cause of the 2026-12-07 "pause landed
// when I came back to the app" bug): the ramp is driven by
// setInterval, and on Android ALL JS timers are driven by React
// Native's JavaTimerManager from a Choreographer frame callback
// that is REMOVED on host pause — timers do not advance while the
// app is backgrounded (a headless task re-posts the callback only
// for the task's own duration, which ends when event delivery
// returns, long before a 500ms ramp finishes). A ramp started from
// a background interruption event therefore freezes near its first
// step and completes only when the app foregrounds. Callers whose
// effect must be prompt while backgrounded must NOT gate on a
// ramp: the playback service skips the fade and pauses immediately
// when backgrounded, and uses snapVolumeTo() below for duck-level
// changes. The ramp is for the foreground case, where it is exact.
// ---------------------------------------------------------------------------

let baseVolume = 1;
let rampTimer: ReturnType<typeof setInterval> | null = null;
let rampSettle: ((completed: boolean) => void) | null = null;

export function cancelVolumeRamp(): void {
  if (rampTimer) {
    clearInterval(rampTimer);
    rampTimer = null;
  }
  const settle = rampSettle;
  rampSettle = null;
  if (settle) {
    journalEvent('ramp', 'superseded/cancelled before completion');
    settle(false);
  }
}

/**
 * Fade the EFFECTIVE volume to `target` over VOLUME_FADE_MS.
 * `multiplier` is the native duck multiplier in effect for the
 * whole ramp (1 normally, 0.5 during a navigation duck — the
 * caller, the playback service, owns that state and retargets the
 * ramp whenever it changes). Resolves true if the fade ran to
 * completion, false if it was superseded or cancelled.
 */
export function rampVolumeTo(target: number, multiplier = 1): Promise<boolean> {
  cancelVolumeRamp();
  const mult = multiplier > 0 ? multiplier : 1;
  const startEffective = baseVolume * mult;
  if (Math.abs(startEffective - target) < 0.001) {
    return Promise.resolve(true);
  }
  const steps = Math.max(1, Math.round(VOLUME_FADE_MS / RAMP_STEP_MS));
  journalEvent(
    'ramp',
    `start: effective ${startEffective.toFixed(2)} -> ${target.toFixed(2)} (multiplier ${mult})`,
  );
  return new Promise<boolean>((resolve) => {
    rampSettle = resolve;
    let step = 0;
    rampTimer = setInterval(() => {
      step += 1;
      const effective = startEffective + ((target - startEffective) * step) / steps;
      baseVolume = Math.min(1, Math.max(0, effective / mult));
      void TrackPlayer.setVolume(baseVolume);
      if (step >= steps) {
        const settle = rampSettle;
        rampSettle = null;
        if (rampTimer) {
          clearInterval(rampTimer);
          rampTimer = null;
        }
        journalEvent('ramp', `complete: effective volume now ${target.toFixed(2)}`);
        settle?.(true);
      }
    }, RAMP_STEP_MS);
  });
}

/** Cancel any ramp and put the base volume back to full, now. */
export async function resetVolumeToFull(): Promise<void> {
  cancelVolumeRamp();
  baseVolume = 1;
  await TrackPlayer.setVolume(1);
}

/**
 * Set the EFFECTIVE volume to `target` immediately — no fade, no
 * timers. For use when the app is backgrounded, where a ramp
 * would freeze (see the ramp section header): the level change
 * still happens, only the cosmetics are skipped. `multiplier`
 * means the same as in rampVolumeTo. Cancels any running ramp
 * (its promise settles false, as usual).
 */
export async function snapVolumeTo(target: number, multiplier = 1): Promise<void> {
  cancelVolumeRamp();
  const mult = multiplier > 0 ? multiplier : 1;
  baseVolume = Math.min(1, Math.max(0, target / mult));
  journalEvent(
    'volume-snap',
    `effective volume set to ${target.toFixed(2)} immediately (multiplier ${mult})`,
  );
  await TrackPlayer.setVolume(baseVolume);
}

/** Deliberate play: record the intent, restore full volume, then play. */
export async function userPlay(): Promise<void> {
  noteUserPlay();
  await resetVolumeToFull();
  journalEvent('play-issued', 'deliberate play (UI / remote / feature)');
  await TrackPlayer.play();
}

/** Deliberate pause: record the intent, stop any fade, then pause. */
export async function userPause(): Promise<void> {
  noteUserPause();
  cancelVolumeRamp();
  journalEvent('pause-issued', 'deliberate pause (UI / remote / feature)');
  await TrackPlayer.pause();
}

// ---------------------------------------------------------------------------
// Previous-track rule (industry standard; user ruling 2026-12-07):
// "previous" RESTARTS the current track when you are more than a
// few seconds into it; only near the start does it go back a track.
// ONE helper for every previous BUTTON / remote event (player
// transport, headset / lock-screen RemotePrevious) so the rule
// cannot drift between surfaces. The album-art swipe in the player
// sheet is deliberately NOT routed through here: it is a
// track-change gesture whose slide commits to an actual track
// change (see player-sheet.tsx), so it keeps the raw skip.
// ---------------------------------------------------------------------------

/** Seconds into a track after which "previous" means "restart it". */
export const PREVIOUS_RESTART_THRESHOLD_S = 3;

/**
 * Previous, the standard way: seek to 0 when more than
 * PREVIOUS_RESTART_THRESHOLD_S into the track, otherwise skip to
 * the actual previous track.
 */
export async function skipPreviousOrRestart(): Promise<void> {
  try {
    const { position } = await TrackPlayer.getProgress();
    if (position > PREVIOUS_RESTART_THRESHOLD_S) {
      await TrackPlayer.seekTo(0);
      return;
    }
  } catch {
    // Progress unreadable (nothing loaded, engine mid-transition):
    // fall through to a plain previous — the least surprising act.
  }
  await TrackPlayer.skipToPrevious();
}
