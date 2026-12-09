import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import {
  ALBUM_GRID_METRICS,
  AlbumCard,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/library-ui';
import { ScreenHeader } from '@/components/screen-header';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getAlbumList, type Album, type Session } from '@/lib/subsonic';
import { ALBUM_PAGE_SIZE, appendAlbums } from '@/services/album-paging';
import { usePrefs } from '@/services/prefs';
import { useStore } from '@/store/use-store';

/**
 * Recently Added = the server's newest-first album list (by date
 * added to the library), paged: the first page loads up front and
 * scrolling appends the next page until the server returns a short
 * page. (It used to be one flat fetch of 60, which silently hid
 * every older addition in a large library.)
 */
export default function RecentlyAddedScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <RecentlyAdded session={session} />;
}

function RecentlyAdded({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Grid spacing follows the albumSize pref (large = tighter
  // padding/gutters, bigger art; compact = the original spacing).
  const grid = ALBUM_GRID_METRICS[usePrefs().albumSize];
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Paging state lives in refs: offsets advance by raw page size
  // (server positions), and a run id keeps a stale in-flight page
  // from landing after a refresh/session change restarts the list.
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  const busyRef = useRef(false);
  const runRef = useRef(0);

  const loadFirst = useCallback(async () => {
    const run = ++runRef.current;
    offsetRef.current = 0;
    hasMoreRef.current = true;
    busyRef.current = true;
    try {
      const page = await getAlbumList(session, 'newest', ALBUM_PAGE_SIZE, 0);
      if (runRef.current !== run) return;
      setAlbums(appendAlbums([], page));
      setError(null);
      offsetRef.current = page.length;
      hasMoreRef.current = page.length === ALBUM_PAGE_SIZE;
    } catch (e) {
      if (runRef.current !== run) return;
      setError(e instanceof Error ? e.message : 'Could not load recently added albums.');
    } finally {
      if (runRef.current === run) {
        busyRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [session]);

  const loadMore = useCallback(async () => {
    if (busyRef.current || !hasMoreRef.current) return;
    const run = runRef.current;
    busyRef.current = true;
    setLoadingMore(true);
    try {
      const page = await getAlbumList(session, 'newest', ALBUM_PAGE_SIZE, offsetRef.current);
      if (runRef.current !== run) return;
      offsetRef.current += page.length;
      hasMoreRef.current = page.length === ALBUM_PAGE_SIZE;
      if (page.length > 0) setAlbums((prev) => appendAlbums(prev, page));
    } catch {
      // A failed later page just ends paging for now; what's loaded
      // stays on screen and pull-to-refresh restarts from page one.
      if (runRef.current === run) hasMoreRef.current = false;
    } finally {
      if (runRef.current === run) {
        busyRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [session]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadFirst();
  }, [loadFirst]);

  return (
    <View style={styles.container}>
      <ScreenHeader title="Recently Added" back />
      {loading ? (
        <LoadingState variant="grid" />
      ) : error ? (
        <ErrorState message={error} />
      ) : albums.length === 0 ? (
        <EmptyState title="Nothing here yet" body="Albums you add to Navidrome will show up here, newest first." />
      ) : (
        <FlatList
          data={albums}
          keyExtractor={(a) => a.id}
          numColumns={2}
          columnWrapperStyle={{ gap: grid.gap }}
          contentContainerStyle={{ padding: grid.padding, gap: grid.gap }}
          renderItem={({ item }) => <AlbumCard session={session} album={item} />}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={theme.amber} style={styles.footerSpinner} />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const createStyles = (_t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  footerSpinner: { paddingVertical: 16 },
});
