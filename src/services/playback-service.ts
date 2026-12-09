import { AppState } from 'react-native';
import TrackPlayer, { Event } from 'react-native-track-player';

import {
  VOLUME_FADE_MS,
  cancelVolumeRamp,
  getPlaybackIntent,
  noteUserPause,
  rampVolumeTo,
  resetVolumeToFull,
  skipPreviousOrRestart,
  snapVolumeTo,
  userPause,
  userPlay,
} from '@/services/playback-intent';
import { journalEvent } from '@/services/playback-journal';

/**
 * Background / lock-screen remote event handler.
 * Registered once from index.ts (the true entry point). Keep this
 * dependency-light: it can run in a headless context when the app is
 * backgrounded.
 *
 * INTERRUPTION POLICY (user rulings, 2026-12-07 — final shape).
 * Android classifies focus requests, and react-native-track-player
 * forwards them all as RemoteDuck events with { paused, permanent }.
 * There are three classes:
 *
 *   DUCK class — navigation prompts and other MAY_DUCK requesters.
 *     Arrives as { paused: false, permanent: false } (requires
 *     alwaysPauseOnInterruption: false in the player setup; with it
 *     true, this class is indistinguishable from the pause class).
 *     Response: fade the music to DUCK_VOLUME over 0.5s, keep
 *     playing; when the prompt ends, fade back to full. Automatic
 *     both ways — prompts are brief and expected mid-drive.
 *
 *   PAUSE class — video players and other plain transient
 *     requesters. Arrives as { paused: true, permanent: false }.
 *     Response: fade to zero over 0.5s, pause, and STAY PAUSED.
 *     No auto-resume, ever: the user switched context on purpose
 *     and music restarting on its own afterward would be jarring.
 *     Intent is converted to a user pause (see playback-intent),
 *     so no later event can resurrect playback; the user presses
 *     play when they want music again, and userPlay restores full
 *     volume before starting.
 *
 *   PERMANENT loss — { permanent: true }. Fade out, pause, stay.
 *
 * PLATFORM FACTS this is built on (verified 2026-12-07 against the
 * installed react-native-track-player 4.1.2 and its KotlinAudio
 * 2.1.0 engine, BaseAudioPlayer.onAudioFocusChange):
 *   - The native side NEVER pauses or resumes the player itself
 *     (RNTP leaves handleAudioFocus off). It only abandons focus
 *     on permanent loss, applies its own duck multiplier (below),
 *     and emits the event. Every pause/resume decision is ours.
 *   - { paused: false } is sent BOTH for a duck request and for a
 *     focus regain — the payload cannot tell them apart. The
 *     handler below is a small state machine (ducked /
 *     pauseClassGainPending) that disambiguates from context.
 *   - On a duck request the native side INSTANTLY multiplies the
 *     output by NATIVE_DUCK_MULTIPLIER (0.5) before this event is
 *     even delivered, and restores the multiplier to 1 on the next
 *     focus change of any kind. The JS fade therefore starts from
 *     an already-halved level on the way down and from the
 *     restored base on the way up; the fade smooths everything
 *     except those two native instants, and end states are exact.
 *     playback-intent's ramp takes the multiplier into account so
 *     the effective level lands on DUCK_VOLUME, not half of it.
 *
 * INVARIANT (2026-12-07, late — after his "it paused when I came
 * back to the app" report): a focus GAIN ({ paused: false }) can
 * never issue a pause. In this handler it can only consume a
 * pause-class tail, end a duck (a ramp UP), or begin a duck (a
 * ramp, no pause). Pauses are issued only by loss events, at the
 * moment they arrive, or by deliberate user/remote/feature
 * actions (userPause / sleep timer). Nothing in the app pauses on
 * foregrounding — the AppState listener registered below only
 * writes to the diagnostics journal (services/playback-journal),
 * which also records every event this handler sees and every
 * action it takes, so the next confusing sequence can be read
 * back instead of guessed at.
 *
 * FROZEN TIMERS (root cause of that report, confirmed 2026-12-07
 * against the installed RN 0.88.1 JavaTimerManager.kt): on
 * Android every JS timer is driven from a Choreographer frame
 * callback that is REMOVED when the host pauses (app
 * backgrounded) and re-posted only for the duration of a headless
 * task — which ends when event delivery returns. A 500ms fade
 * started by a background interruption event therefore froze
 * near its first step; the music played at full volume for the
 * whole excursion and the pause landed on foregrounding, ~13s
 * late in his recording. Consequences, implemented below:
 *   - A pause-class / permanent loss that arrives while the app
 *     is NOT foreground-active skips the fade entirely and pauses
 *     immediately. The 0.5s fade is a foreground courtesy; it may
 *     never delay a pause past the moment of the loss.
 *   - Even in the foreground, fadeOutAndPause races the ramp
 *     against a hard deadline so the pause can never wait on
 *     ramp completion alone (e.g. backgrounding mid-fade freezes
 *     both timers, and whichever expires first on the next frame
 *     after resume issues the pause — the journal's timestamps
 *     show that gap honestly rather than hiding it).
 *   - Duck level changes use fadeOrSnapVolumeTo: a fade in the
 *     foreground, an immediate set when backgrounded (a nav
 *     prompt ducked 13 seconds late would be no duck at all).
 */

/** Music level under a navigation prompt (effective, 0–1). */
const DUCK_VOLUME = 0.2;
/** KotlinAudio's own duck multiplier — mirrored so fades can aim through it. */
const NATIVE_DUCK_MULTIPLIER = 0.5;
/**
 * A nav prompt never ducks music for this long. If the duck state
 * is somehow still standing after 30s (a lost or misread event),
 * the watchdog quietly restores full volume instead of leaving
 * playback stuck quiet.
 */
const DUCK_WATCHDOG_MS = 30_000;

let ducked = false;
let pauseClassGainPending = false;
let duckWatchdog: ReturnType<typeof setTimeout> | null = null;
/**
 * Wall-clock arrival time of the most recent loss event (pause
 * class or permanent). fadeOutAndPause stamps its pause-issued
 * journal entry with the elapsed time since this moment, so a
 * late pause is visible in the journal as a number, not inferred.
 */
let lastLossAt = 0;
/**
 * True while a fadeOutAndPause() is between "intent converted to
 * paused" and "TrackPlayer.pause() issued". Intent alone cannot
 * express "a pause is coming": a permanent loss landing inside
 * that ~500ms window reads intent 'paused' and must NOT mistake
 * the situation for "already paused" — the in-flight fade can be
 * superseded by the very cancel the permanent branch performs,
 * and then its pause would never fire. The permanent branch
 * therefore treats an in-flight fade exactly like playing.
 */
let fadePauseInFlight = false;
/**
 * Generation counter for fadePauseInFlight: when a second
 * fadeOutAndPause supersedes the first (permanent loss over a
 * pause-class fade), the superseded invocation's finally must not
 * clear the flag out from under its replacement.
 */
let fadePauseGeneration = 0;

function clearDuckWatchdog(): void {
  if (duckWatchdog) {
    clearTimeout(duckWatchdog);
    duckWatchdog = null;
  }
}

function armDuckWatchdog(): void {
  clearDuckWatchdog();
  duckWatchdog = setTimeout(() => {
    duckWatchdog = null;
    if (!ducked) return;
    ducked = false;
    journalEvent('watchdog', 'duck stood past 30s; restoring full volume');
    if (getPlaybackIntent() === 'playing') {
      void fadeOrSnapVolumeTo(1, 1);
    }
  }, DUCK_WATCHDOG_MS);
}

/**
 * Move the effective volume to `target`: a 0.5s fade when the app
 * is foreground-active, an immediate set when it is not. JS
 * timers freeze while the app is backgrounded (see the header),
 * so a background fade would not move at all until foregrounding
 * — for a duck that defeats the purpose, and for a restore it
 * leaves the level wrong for the whole excursion. Nobody is
 * watching the screen in that state; the level is what matters.
 */
async function fadeOrSnapVolumeTo(target: number, multiplier: number): Promise<void> {
  if (AppState.currentState !== 'active') {
    await snapVolumeTo(target, multiplier);
  } else {
    await rampVolumeTo(target, multiplier);
  }
}

/**
 * Shared tail of the pause and permanent classes: fade to zero,
 * pause, then restore the stored volume to full while paused
 * (inaudible) so the bookkeeping is clean — the next play, however
 * it is triggered, starts at full volume. If the fade is
 * superseded mid-flight (the user pressed play), whoever cancelled
 * it owns the player now and this does nothing further.
 *
 * The pause may NOT wait on the fade. JS timers freeze while the
 * app is backgrounded (header, "FROZEN TIMERS"), and an
 * interruption loss by definition usually arrives with another
 * app in front — the original version of this function gated the
 * pause on ramp completion and produced a pause that landed on
 * foregrounding, ~13s late. So: backgrounded → skip the fade,
 * pause now. Foreground → race the ramp against a hard deadline
 * (fade + margin); whichever finishes first issues the pause.
 */
async function fadeOutAndPause(): Promise<void> {
  fadePauseInFlight = true;
  const generation = ++fadePauseGeneration;
  const elapsedSinceLoss = () => `${Date.now() - lastLossAt}ms after loss`;
  try {
    journalEvent('fade-out', `begin (appState=${AppState.currentState ?? 'unknown'})`);
    if (AppState.currentState !== 'active') {
      cancelVolumeRamp();
      journalEvent(
        'pause-issued',
        `interruption handler (immediate — app backgrounded, fade skipped; ${elapsedSinceLoss()})`,
      );
      await TrackPlayer.pause();
      await resetVolumeToFull();
      return;
    }
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
    const deadline = new Promise<'deadline'>((resolve) => {
      deadlineTimer = setTimeout(() => resolve('deadline'), VOLUME_FADE_MS + 250);
    });
    const rampOutcome: Promise<'ramp' | 'superseded'> = rampVolumeTo(0, 1).then((completed) =>
      completed ? 'ramp' : 'superseded',
    );
    const outcome = await Promise.race([rampOutcome, deadline]);
    if (deadlineTimer) {
      clearTimeout(deadlineTimer);
      deadlineTimer = null;
    }
    if (outcome === 'superseded') return;
    if (outcome === 'deadline') {
      // The ramp should have finished by now; it is still in
      // flight (timers throttled or frozen mid-fade). Stop
      // waiting on it — the pause is already overdue.
      cancelVolumeRamp();
      journalEvent(
        'pause-issued',
        `interruption handler (fade deadline — ramp still in flight; ${elapsedSinceLoss()})`,
      );
    } else {
      journalEvent('pause-issued', `interruption handler (after fade-out; ${elapsedSinceLoss()})`);
    }
    await TrackPlayer.pause();
    await resetVolumeToFull();
  } finally {
    if (fadePauseGeneration === generation) {
      fadePauseInFlight = false;
    }
  }
}

let appStateJournalRegistered = false;

export async function PlaybackService(): Promise<void> {
  // Foreground/background transitions are journaled so a future
  // "it paused when I came back" report can be checked against
  // the focus events themselves. This listener RECORDS ONLY — no
  // playback decision is ever made from app visibility, and a
  // focus gain never issues a pause (see the handler below).
  if (!appStateJournalRegistered) {
    appStateJournalRegistered = true;
    AppState.addEventListener('change', (state) => {
      journalEvent('app-state', `-> ${state}`);
    });
  }

  TrackPlayer.addEventListener(Event.RemotePlay, () => userPlay());
  TrackPlayer.addEventListener(Event.RemotePause, () => userPause());
  TrackPlayer.addEventListener(Event.RemoteStop, async () => {
    journalEvent('remote-stop', 'stop requested (remote / notification)');
    noteUserPause();
    cancelVolumeRamp();
    await TrackPlayer.stop();
  });
  TrackPlayer.addEventListener(Event.RemoteNext, () => TrackPlayer.skipToNext());
  // Previous follows the standard restart rule (see
  // playback-intent.ts): >3s in restarts the track, otherwise it
  // goes back a track — same as the player's transport button.
  TrackPlayer.addEventListener(Event.RemotePrevious, () => void skipPreviousOrRestart());
  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => TrackPlayer.seekTo(event.position));
  TrackPlayer.addEventListener(Event.RemoteJumpForward, (event) =>
    TrackPlayer.seekBy(event.interval ?? 10),
  );
  TrackPlayer.addEventListener(Event.RemoteJumpBackward, (event) =>
    TrackPlayer.seekBy(-(event.interval ?? 10)),
  );

  TrackPlayer.addEventListener(Event.RemoteDuck, async (event) => {
    journalEvent(
      'duck-event',
      `paused=${event.paused} permanent=${event.permanent} (intent=${getPlaybackIntent()}, ducked=${ducked}, gainPending=${pauseClassGainPending}, fadeInFlight=${fadePauseInFlight})`,
    );
    if (event.paused || event.permanent) {
      // A loss of either class: stamp its arrival so the
      // pause-issued entry can report how long the pause took.
      lastLossAt = Date.now();
    }
    if (event.permanent) {
      // Another app took focus for good: fade out, pause, stay.
      // "Was playing" includes a fade-out already in flight from a
      // pause-class loss moments earlier: intent has already been
      // converted to 'paused' by that handler, but its pause has
      // not landed yet, and the cancel below would supersede its
      // ramp and silently drop the pause — leaving the player
      // playing after a permanent loss. Running fadeOutAndPause
      // here supersedes the in-flight ramp instead (it settles
      // false and steps aside), so exactly one pause lands.
      pauseClassGainPending = false;
      ducked = false;
      clearDuckWatchdog();
      const wasPlaying = getPlaybackIntent() === 'playing' || fadePauseInFlight;
      journalEvent('handler', `permanent loss; wasPlaying=${wasPlaying}`);
      noteUserPause();
      if (wasPlaying) {
        await fadeOutAndPause();
      } else {
        cancelVolumeRamp();
        await resetVolumeToFull();
      }
      return;
    }

    if (event.paused) {
      // PAUSE class (video & other content sources): fade out,
      // pause, stay paused. The matching regain is marked pending
      // so it can be told apart from a duck request when it lands;
      // intent converts to a user pause, so nothing downstream —
      // regain, duck cycle, watchdog — can auto-resume.
      pauseClassGainPending = true;
      if (ducked) {
        // A duck was in progress; the pause class supersedes it.
        // (The native side has already restored its multiplier on
        // this very event, so the fade below runs at multiplier 1.)
        ducked = false;
        clearDuckWatchdog();
      }
      journalEvent(
        'handler',
        `pause-class loss; intent=${getPlaybackIntent()}, fadeInFlight=${fadePauseInFlight}`,
      );
      if (getPlaybackIntent() === 'playing') {
        noteUserPause();
        await fadeOutAndPause();
      }
      return;
    }

    // paused === false: a duck request OR a focus regain — same
    // payload, decided by state.
    if (pauseClassGainPending) {
      // The tail of a pause-class cycle: its regain, or a duck
      // re-dispatch stacked above the interrupting app. Pause-class
      // interruptions never resume and never start a duck from
      // their tail, so this event changes nothing.
      pauseClassGainPending = false;
      journalEvent('handler', 'gain consumed as pause-class tail; no action');
      return;
    }
    if (ducked) {
      // The duck is over (prompt ended): fade back to full.
      ducked = false;
      clearDuckWatchdog();
      journalEvent('handler', 'gain while ducked; duck ends, restore full volume');
      await fadeOrSnapVolumeTo(1, 1);
      return;
    }
    if (getPlaybackIntent() === 'playing') {
      // A duck request (navigation class): fade down, keep playing.
      ducked = true;
      armDuckWatchdog();
      journalEvent('handler', 'duck request; fading to DUCK_VOLUME, keep playing');
      await fadeOrSnapVolumeTo(DUCK_VOLUME, NATIVE_DUCK_MULTIPLIER);
    } else {
      journalEvent('handler', 'paused=false event while user-paused; no action');
    }
    // Otherwise the user has playback paused; a duck request
    // against silence changes nothing.
  });
}
