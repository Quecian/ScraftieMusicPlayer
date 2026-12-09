import TrackPlayer, {
  AndroidAudioContentType,
  AppKilledPlaybackBehavior,
  Capability,
  RepeatMode,
  type Track,
} from 'react-native-track-player';

import { coverArtUrl, streamUrl, type Session, type Song } from '@/lib/subsonic';
import { getDownloadedUri } from '@/services/downloads';
import { userPlay } from '@/services/playback-intent';
import { getPref } from '@/services/prefs';
import { noteQueueOrderChanged } from '@/player/queuing/write-lock';
import { setNewQueue } from '@/stores/player/queue';
import { useStore } from '@/store/use-store';

let setupDone = false;

export async function setupPlayer(): Promise<void> {
  if (setupDone) return;
  try {
    await TrackPlayer.setupPlayer({
      androidAudioContentType: AndroidAudioContentType.Music,
    });
  } catch (error) {
    // setupPlayer throws if it was already called (e.g. after a reload).
    const message = error instanceof Error ? error.message : '';
    if (!message.toLowerCase().includes('already')) throw error;
  }
  await TrackPlayer.updateOptions({
    // Audio focus (revised 2026-12-07): alwaysPauseOnInterruption
    // is FALSE so Android's two transient interruption classes stay
    // distinguishable in the playback service. With it false, a
    // MAY_DUCK request (navigation prompts) surfaces as a RemoteDuck
    // event with paused: false and the service fades the music
    // under it; a plain transient request (video and other content
    // apps) surfaces with paused: true and the service fades out,
    // pauses, and stays paused (no auto-resume — user ruling). With
    // the flag true (the 2026-11-27 setup), KotlinAudio reports
    // CAN_DUCK as paused: true too, collapsing both classes into
    // "pause" and making the navigation duck impossible. Permanent
    // loss arrives as permanent: true either way. Requesting focus
    // happens natively when playback starts, which pauses other
    // players.
    android: {
      alwaysPauseOnInterruption: false,
      appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
    },
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
      Capability.JumpForward,
      Capability.JumpBackward,
      Capability.Stop,
    ],
    compactCapabilities: [Capability.Play, Capability.Pause, Capability.SkipToNext],
    forwardJumpInterval: 10,
    backwardJumpInterval: 10,
    progressUpdateEventInterval: 1,
  });
  await TrackPlayer.setRepeatMode(RepeatMode.Off);
  setupDone = true;
}

/**
 * The engine queue, with concurrent calls deduplicated
 * (round-2 fix pass, 2026-12-08 - Item Zero). A single track
 * change used to fan out into THREE full getQueue() calls -
 * the player sheet's bounds refresh, the player's queue
 * refresh, and the queue sheet's refresh - each hauling the
 * whole queue (up to 500 tracks) across the bridge in the same
 * tick, crowding the very polls that keep the seekbar and the
 * clocks honest. Callers that fire together now share ONE
 * in-flight fetch. There is deliberately no time-based cache:
 * the moment the shared fetch settles, the next caller gets a
 * fresh read, so a mutation can never be masked by a stale
 * copy. Callers must treat the returned array as read-only
 * (all current callers do - they slice windows or adopt it as
 * display state; the drag settle's reconciliation read keeps
 * using TrackPlayer.getQueue() directly, since it must see the
 * post-move truth).
 */
let queueInFlight: Promise<Track[]> | null = null;

export function getQueueShared(): Promise<Track[]> {
  if (!queueInFlight) {
    const request = TrackPlayer.getQueue().finally(() => {
      if (queueInFlight === request) queueInFlight = null;
    });
    queueInFlight = request;
  }
  return queueInFlight;
}

export function songToTrack(session: Session, song: Song, localUri?: string | null): Track {
  return {
    id: song.id,
    url: localUri ?? streamUrl(session, song.id),
    title: song.title,
    artist: song.artist,
    album: song.album,
    artwork: coverArtUrl(session, song.coverArt, 600),
    duration: song.duration,
  };
}

/** Resolve a song to a playable track, preferring its downloaded file. */
export async function resolveTrack(session: Session, song: Song): Promise<Track> {
  let localUri: string | null = null;
  if (await getPref('preferDownloads')) {
    localUri = await getDownloadedUri(song.id);
  }
  trackMeta.set(song.id, {
    bitRate: song.bitRate,
    suffix: song.suffix,
    albumId: song.albumId,
    coverArt: song.coverArt,
    isLocal: localUri != null,
  });
  return songToTrack(session, song, localUri);
}

/**
 * Per-track facts RNTP's Track type doesn't carry (format, album id,
 * whether the playing file is a local download). The player reads
 * these for its format line / overflow menu.
 */
export interface TrackMeta {
  bitRate?: number;
  suffix?: string;
  albumId?: string;
  coverArt?: string;
  isLocal?: boolean;
}

const trackMeta = new Map<string, TrackMeta>();

export function getTrackMeta(trackId: string | undefined): TrackMeta {
  if (!trackId) return {};
  return trackMeta.get(trackId) ?? {};
}

/** Replace the queue with these songs and start at `startIndex`. */
export async function playSongs(
  session: Session,
  songs: Song[],
  startIndex = 0,
  sourceLabel?: string,
): Promise<void> {
  if (songs.length === 0) return;
  await setupPlayer();
  const tracks = await Promise.all(songs.map((song) => resolveTrack(session, song)));
  // The shuffle snapshot belongs to the queue being replaced; a
  // stale one would make isShuffleSnapshotActive() lie about the
  // fresh queue (and a later "shuffle off" would chase dead ids).
  upcomingSnapshot = null;
  await TrackPlayer.reset();
  await TrackPlayer.add(tracks);
  // The engine queue was replaced wholesale, outside the
  // write lock: bump the order generation so an engine sync
  // whose read straddles this build discards it and re-reads
  // (follow-up pass, item 8).
  noteQueueOrderChanged();
  if (startIndex > 0) await TrackPlayer.skip(startIndex);
  if (sourceLabel) useStore.getState().setQueueSource(sourceLabel);
  // Publication pass (2026-12-08): this function BUILT the
  // queue - every track's full record is in hand - so the
  // queue store publishes it synchronously, here, with the
  // start index: queue + currentIndex + source label in one
  // commit (the store's own setNewQueue). Before this, the
  // store learned about a new queue only when the engine's
  // track-change event triggered a full getQueue() re-read
  // of the very tracks this function had just resolved -
  // the same late-publication pattern as every other change
  // path, at the one moment the data was most certainly
  // already in the app. The engine sync remains as the
  // reconciler behind it.
  setNewQueue(tracks, sourceLabel ?? useStore.getState().queueSource, startIndex, false);
  // Starting a queue is a deliberate play: record the intent (and
  // clear any outstanding interruption pause) via playback-intent.
  await userPlay();
}

/** Play a single song on its own (used from search results). */
export async function playSong(session: Session, song: Song): Promise<void> {
  await playSongs(session, [song], 0, 'Search');
}

// ---------------------------------------------------------------------------
// Shuffle (RNTP v4 has no built-in shuffle mode)
//
// Implemented honestly on top of the real queue: turning shuffle on
// snapshots the order of the *upcoming* tracks and permutes them with
// TrackPlayer.move; turning it off restores the snapshot order. The
// active track is never moved, so playback is never interrupted.
// ---------------------------------------------------------------------------

let upcomingSnapshot: string[] | null = null;

/** Move upcoming tracks (everything after the active one) into the given id order. */
async function applyUpcomingOrder(activeIndex: number, desiredIds: string[]): Promise<void> {
  for (let slot = 0; slot < desiredIds.length; slot++) {
    const targetPos = activeIndex + 1 + slot;
    const current = await TrackPlayer.getQueue();
    const fromPos = current.findIndex(
      (t, idx) => idx > activeIndex && String(t.id) === desiredIds[slot],
    );
    if (fromPos > targetPos) {
      await TrackPlayer.move(fromPos, targetPos).catch(() => {});
    }
  }
}

export async function setQueueShuffle(on: boolean): Promise<void> {
  const queue = await TrackPlayer.getQueue();
  const activeIndex = (await TrackPlayer.getActiveTrackIndex()) ?? -1;
  if (queue.length - activeIndex < 3) {
    upcomingSnapshot = null;
    return; // Nothing meaningful to shuffle.
  }
  // The moves below rewrite the engine queue's order without
  // taking the queue write lock (Claude's "lost sync" case):
  // bump the order generation before and after, so a sync
  // read that began before the shuffle is discarded as stale
  // and re-run against the settled order (follow-up pass,
  // item 8).
  noteQueueOrderChanged();
  if (on) {
    const upcoming = queue.slice(activeIndex + 1).map((t) => String(t.id));
    upcomingSnapshot = upcoming;
    const shuffled = [...upcoming];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    await applyUpcomingOrder(activeIndex, shuffled);
  } else if (upcomingSnapshot) {
    const snapshot = upcomingSnapshot;
    upcomingSnapshot = null;
    await applyUpcomingOrder(activeIndex, snapshot);
  }
  noteQueueOrderChanged();
}

export function isShuffleSnapshotActive(): boolean {
  return upcomingSnapshot != null;
}
