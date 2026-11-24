import TrackPlayer, {
  AndroidAudioContentType,
  Capability,
  RepeatMode,
  type Track,
} from 'react-native-track-player';

import { coverArtUrl, streamUrl, type Session, type Song } from '@/lib/subsonic';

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
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
      Capability.Stop,
    ],
    compactCapabilities: [Capability.Play, Capability.Pause, Capability.SkipToNext],
    progressUpdateEventInterval: 1,
  });
  await TrackPlayer.setRepeatMode(RepeatMode.Off);
  setupDone = true;
}

export function songToTrack(session: Session, song: Song): Track {
  const url = streamUrl(session, song.id);
  return {
    id: song.id,
    url,
    title: song.title,
    artist: song.artist,
    album: song.album,
    artwork: coverArtUrl(session, song.coverArt, 300),
    duration: song.duration,
  };
}

/** Replace the queue with these songs and start at `startIndex`. */
export async function playSongs(
  session: Session,
  songs: Song[],
  startIndex = 0,
): Promise<void> {
  if (songs.length === 0) return;
  await setupPlayer();
  const tracks = songs.map((song) => songToTrack(session, song));
  await TrackPlayer.reset();
  await TrackPlayer.add(tracks);
  if (startIndex > 0) await TrackPlayer.skip(startIndex);
  await TrackPlayer.play();
}

/** Play a single song on its own (used from search results). */
export async function playSong(session: Session, song: Song): Promise<void> {
  await playSongs(session, [song], 0);
}
