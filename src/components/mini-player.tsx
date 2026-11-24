import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import TrackPlayer, {
  State,
  useActiveTrack,
  usePlaybackState,
  useProgress,
} from 'react-native-track-player';

export function MiniPlayer() {
  const track = useActiveTrack();
  const { state } = usePlaybackState();
  const { position, duration } = useProgress();
  const pathname = usePathname();

  if (!track || pathname === '/player') return null;

  const playing = state === State.Playing || state === State.Buffering;
  const progress = duration > 0 ? position / duration : 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
      </View>
      <Pressable style={styles.row} onPress={() => router.push('/player')}>
        {track.artwork ? (
          <Image source={{ uri: track.artwork }} style={styles.art} />
        ) : (
          <View style={[styles.art, styles.artPlaceholder]} />
        )}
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
          onPress={() => (playing ? TrackPlayer.pause() : TrackPlayer.play())}>
          <Text style={styles.controlText}>{playing ? '❚❚' : '▶'}</Text>
        </Pressable>
        <Pressable style={styles.control} hitSlop={10} onPress={() => TrackPlayer.skipToNext()}>
          <Text style={styles.controlText}>⏭</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#1c1c1c', borderTopWidth: 1, borderTopColor: '#2c2c2c' },
  progressTrack: { height: 2, backgroundColor: '#333' },
  progressFill: { height: 2, backgroundColor: '#208aef' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 10 },
  art: { width: 44, height: 44, borderRadius: 6, backgroundColor: '#2a2a2a' },
  artPlaceholder: {},
  text: { flex: 1 },
  title: { color: '#fff', fontSize: 15, fontWeight: '600' },
  artist: { color: '#999', fontSize: 13 },
  control: { paddingHorizontal: 8, paddingVertical: 6 },
  controlText: { color: '#fff', fontSize: 18 },
});
