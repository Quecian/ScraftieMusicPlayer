import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import TrackPlayer, {
  RepeatMode,
  State,
  useActiveTrack,
  usePlaybackState,
  useProgress,
} from 'react-native-track-player';

import { useEffect, useState } from 'react';

import { formatDuration } from '@/lib/subsonic';

export default function PlayerScreen() {
  const track = useActiveTrack();
  const { state } = usePlaybackState();
  const { position, duration } = useProgress();
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(RepeatMode.Off);

  useEffect(() => {
    TrackPlayer.getRepeatMode().then(setRepeatMode).catch(() => {});
  }, []);

  if (!track) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>Nothing playing. Pick an album from your library.</Text>
      </View>
    );
  }

  const playing = state === State.Playing || state === State.Buffering;
  const progress = duration > 0 ? position / duration : 0;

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

  const repeatLabel =
    repeatMode === RepeatMode.Queue ? 'Repeat all' : repeatMode === RepeatMode.Track ? 'Repeat 1' : 'Repeat off';

  return (
    <View style={styles.container}>
      {track.artwork ? (
        <Image source={{ uri: track.artwork }} style={styles.art} />
      ) : (
        <View style={[styles.art, styles.artPlaceholder]} />
      )}
      <Text style={styles.title} numberOfLines={2}>
        {track.title ?? 'Unknown title'}
      </Text>
      <Text style={styles.artist} numberOfLines={1}>
        {track.artist ?? ''}
      </Text>
      <Text style={styles.album} numberOfLines={1}>
        {track.album ?? ''}
      </Text>

      <Pressable
        style={styles.progressTrack}
        onPress={(e) => {
          if (duration <= 0) return;
          const width = 320;
          const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / width));
          TrackPlayer.seekTo(ratio * duration);
        }}>
        <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
      </Pressable>
      <View style={styles.times}>
        <Text style={styles.time}>{formatDuration(position)}</Text>
        <Text style={styles.time}>{formatDuration(duration)}</Text>
      </View>

      <View style={styles.controls}>
        <Pressable style={styles.control} onPress={() => TrackPlayer.skipToPrevious()}>
          <Text style={styles.controlText}>⏮</Text>
        </Pressable>
        <Pressable
          style={[styles.control, styles.playControl]}
          onPress={() => (playing ? TrackPlayer.pause() : TrackPlayer.play())}>
          <Text style={styles.playText}>{playing ? '❚❚' : '▶'}</Text>
        </Pressable>
        <Pressable style={styles.control} onPress={() => TrackPlayer.skipToNext()}>
          <Text style={styles.controlText}>⏭</Text>
        </Pressable>
      </View>

      <Pressable onPress={cycleRepeat} hitSlop={10}>
        <Text style={[styles.repeat, repeatMode !== RepeatMode.Off && styles.repeatActive]}>
          {repeatLabel}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111', alignItems: 'center', padding: 24 },
  center: { flex: 1, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', padding: 24 },
  art: { width: 300, height: 300, borderRadius: 14, backgroundColor: '#222', marginTop: 12, marginBottom: 24 },
  artPlaceholder: {},
  title: { color: '#fff', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  artist: { color: '#bbb', fontSize: 17, marginTop: 6, textAlign: 'center' },
  album: { color: '#777', fontSize: 14, marginTop: 2, textAlign: 'center' },
  progressTrack: {
    width: 320,
    maxWidth: '100%',
    height: 22,
    justifyContent: 'center',
    marginTop: 28,
  },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: '#208aef' },
  times: { width: 320, maxWidth: '100%', flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: '#888', fontSize: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 20 },
  control: { padding: 10 },
  controlText: { color: '#fff', fontSize: 30 },
  playControl: {
    backgroundColor: '#208aef',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: '#fff', fontSize: 26 },
  repeat: { color: '#777', fontSize: 14, fontWeight: '600', marginTop: 22 },
  repeatActive: { color: '#208aef' },
  hint: { color: '#888', fontSize: 15, textAlign: 'center' },
});
