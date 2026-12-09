import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import TrackPlayer from 'react-native-track-player';

import { EmptyState, ErrorState, LoadingState } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getRadioStations, type RadioStation, type Session } from '@/lib/subsonic';
import { noteQueueOrderChanged } from '@/player/queuing/write-lock';
import { setupPlayer } from '@/services/playback';
import { userPlay } from '@/services/playback-intent';
import { useStore } from '@/store/use-store';

/**
 * Internet radio stations configured on the user's Navidrome server
 * (Subsonic getInternetRadioStations). Tapping one streams it live
 * through the same player/queue machinery as library tracks.
 */
export default function RadioScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <RadioStations session={session} />;
}

function RadioStations({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [stations, setStations] = useState<RadioStation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const setQueueSource = useStore((s) => s.setQueueSource);

  const load = useCallback(async () => {
    try {
      setStations(await getRadioStations(session));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load radio stations.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  async function playStation(station: RadioStation) {
    await setupPlayer();
    await TrackPlayer.reset();
    await TrackPlayer.add({
      id: `radio-${station.id}`,
      url: station.streamUrl,
      title: station.name,
      artist: 'Internet radio',
      album: 'Radio Stations',
    });
    // The engine queue was replaced wholesale: bump the
    // order generation so a straddling engine sync discards
    // its read (follow-up pass, item 8).
    noteQueueOrderChanged();
    setQueueSource('Radio Stations');
    await userPlay();
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Radio Stations" back />
      {loading ? (
        <LoadingState label="Loading stations from your server…" />
      ) : error ? (
        <ErrorState message={error} />
      ) : stations.length === 0 ? (
        <EmptyState
          title="No radio stations on your server"
          body="Navidrome doesn't ship with stations built in. Add internet radio stations in Navidrome's settings and they'll appear here."
        />
      ) : (
        <FlatList
          data={stations}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => void playStation(item)}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>▶</Text>
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {item.homePageUrl ?? item.streamUrl}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  list: { paddingHorizontal: 12, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: t.amberWash,
    borderWidth: 1,
    borderColor: t.amberDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: t.amber, fontSize: 15 },
  rowText: { flex: 1 },
  name: { color: t.text, fontSize: 16, fontWeight: '600' },
  sub: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
});
