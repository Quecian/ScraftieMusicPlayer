import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { EmptyState, SongRow } from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import { loadRecentlyPlayed, type RecentEntry } from '@/services/recent';
import { useStore } from '@/store/use-store';

/**
 * Recently Played renders the app's own recorded play history
 * (Subsonic exposes no per-song play history to read back). Every
 * track that becomes active in the player is recorded locally.
 */
export default function RecentlyPlayedScreen() {
  const session = useStore((s) => s.session);
  const [entries, setEntries] = useState<RecentEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      void loadRecentlyPlayed().then(setEntries);
    }, []),
  );

  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Recently Played" back />
      {entries.length === 0 ? (
        <EmptyState
          title="Nothing played yet"
          body="Songs you play will be listed here, most recent first."
        />
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(e) => `${e.id}-${e.playedAt}`}
          renderItem={({ item, index }) => (
            <SongRow
              session={session}
              song={item}
              queue={entries}
              index={index}
              sourceLabel="Recently Played"
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
});
