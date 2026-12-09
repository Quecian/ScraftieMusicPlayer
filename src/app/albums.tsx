import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArrowUpDown, Check } from 'lucide-react-native';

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
import {
  ALBUM_PAGE_SIZE,
  appendAlbums,
  fetchAlbumsSorted,
  isNativeOrderSort,
  nativeListType,
  type AlbumSortMode,
  type OrderedAlbumListType,
} from '@/services/album-paging';
import { loadPrefs, setPref, usePrefs } from '@/services/prefs';
import { useStore } from '@/store/use-store';

/**
 * Albums — its OWN screen (his ruling, 2026-12-07): the drawer's
 * Albums entry used to land on Home, making Albums and Home the
 * same place. Home is the sections screen; this is the full-library
 * album grid, uncapped (album-paging helpers; the old 120 ceiling
 * stays retired).
 *
 * Sort (also his ruling): DEFAULT is Name A–Z, the server's native
 * alphabeticalByName order. The sort button in the header (icon +
 * active short label) opens a bottom sheet: Date added newest /
 * oldest, Name A–Z / Z–A, Random. Native-order modes page
 * incrementally like Recently Added; the flipped modes load the
 * complete list and reverse it (exact, no window); Random is one
 * reshuffled fetch. The choice persists via services/prefs
 * (albumsSort), so the screen reopens the way he left it.
 */

const SORT_OPTIONS: { mode: AlbumSortMode; short: string; label: string; hint?: string }[] = [
  { mode: 'newest', short: 'Newest', label: 'Date added, newest first' },
  { mode: 'oldest', short: 'Oldest', label: 'Date added, oldest first' },
  { mode: 'name-asc', short: 'A–Z', label: 'Name, A to Z' },
  { mode: 'name-desc', short: 'Z–A', label: 'Name, Z to A' },
  { mode: 'random', short: 'Random', label: 'Random', hint: 'One shuffled batch — pull to refresh for another' },
];

function shortLabel(mode: AlbumSortMode): string {
  return SORT_OPTIONS.find((o) => o.mode === mode)?.short ?? 'A–Z';
}

export default function AlbumsScreen() {
  const session = useStore((s) => s.session);
  if (!session) return <EmptyState title="Not connected" body="Log in from the library first." />;
  return <Albums session={session} />;
}

function Albums({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Grid spacing follows the albumSize pref (large = tighter
  // padding/gutters, bigger art; compact = the original spacing).
  const grid = ALBUM_GRID_METRICS[usePrefs().albumSize];
  // null until the persisted sort has loaded, so the first fetch
  // already uses his saved mode instead of flashing the default.
  const [sort, setSort] = useState<AlbumSortMode | null>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Paging state in refs (same pattern as Recently Added): offsets
  // advance by raw page size, and a run id keeps a stale in-flight
  // page from landing after a refresh or sort change restarts.
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(false);
  const busyRef = useRef(false);
  const runRef = useRef(0);

  useEffect(() => {
    let live = true;
    loadPrefs()
      .then((p) => {
        if (live) setSort(p.albumsSort);
      })
      .catch(() => {
        if (live) setSort('name-asc');
      });
    return () => {
      live = false;
    };
  }, []);

  const loadFirst = useCallback(
    async (mode: AlbumSortMode) => {
      const run = ++runRef.current;
      offsetRef.current = 0;
      hasMoreRef.current = false;
      busyRef.current = true;
      try {
        if (isNativeOrderSort(mode)) {
          const type = nativeListType(mode) as OrderedAlbumListType;
          const page = await getAlbumList(session, type, ALBUM_PAGE_SIZE, 0);
          if (runRef.current !== run) return;
          setAlbums(appendAlbums([], page));
          offsetRef.current = page.length;
          hasMoreRef.current = page.length === ALBUM_PAGE_SIZE;
        } else {
          // Flipped modes need the complete set before they can
          // display anything; random is a single fetch by design.
          const all = await fetchAlbumsSorted(session, mode);
          if (runRef.current !== run) return;
          setAlbums(all);
        }
        setError(null);
      } catch (e) {
        if (runRef.current !== run) return;
        setError(e instanceof Error ? e.message : 'Could not load albums.');
      } finally {
        if (runRef.current === run) {
          busyRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [session],
  );

  const loadMore = useCallback(async () => {
    if (!sort || !isNativeOrderSort(sort)) return;
    if (busyRef.current || !hasMoreRef.current) return;
    const run = runRef.current;
    busyRef.current = true;
    setLoadingMore(true);
    try {
      const type = nativeListType(sort) as OrderedAlbumListType;
      const page = await getAlbumList(session, type, ALBUM_PAGE_SIZE, offsetRef.current);
      if (runRef.current !== run) return;
      offsetRef.current += page.length;
      hasMoreRef.current = page.length === ALBUM_PAGE_SIZE;
      if (page.length > 0) setAlbums((prev) => appendAlbums(prev, page));
    } catch {
      // A failed later page ends paging for now; what's loaded
      // stays on screen and pull-to-refresh restarts from page one.
      if (runRef.current === run) hasMoreRef.current = false;
    } finally {
      if (runRef.current === run) {
        busyRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [session, sort]);

  useEffect(() => {
    if (!sort) return;
    void loadFirst(sort);
  }, [sort, loadFirst]);

  const onRefresh = useCallback(() => {
    if (!sort) return;
    setRefreshing(true);
    void loadFirst(sort);
  }, [sort, loadFirst]);

  const chooseSort = useCallback(
    (mode: AlbumSortMode) => {
      setSheetOpen(false);
      if (mode === sort) return;
      void setPref('albumsSort', mode);
      // Loading flips here (event handler) rather than in the load
      // effect; the initial mount is covered by loading's initial
      // true, and loadFirst's finally clears it on every path.
      setLoading(true);
      setSort(mode);
    },
    [sort],
  );

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Albums"
        back
        right={
          <Pressable style={styles.sortButton} onPress={() => setSheetOpen(true)} hitSlop={6}>
            <ArrowUpDown size={17} color={theme.amber} />
            <Text style={styles.sortLabel}>{sort ? shortLabel(sort) : 'A–Z'}</Text>
          </Pressable>
        }
      />
      {loading ? (
        <LoadingState variant="grid" />
      ) : error ? (
        <ErrorState message={error} />
      ) : albums.length === 0 ? (
        <EmptyState title="No albums yet" body="Albums in your Navidrome library will show up here." />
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

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <Pressable style={styles.sheetOverlay} onPress={() => setSheetOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Sort albums</Text>
            {SORT_OPTIONS.map((opt) => {
              const active = opt.mode === sort;
              return (
                <Pressable
                  key={opt.mode}
                  style={styles.sheetRow}
                  onPress={() => chooseSort(opt.mode)}>
                  <View style={styles.sheetText}>
                    <Text style={[styles.sheetLabel, active && styles.sheetLabelActive]}>
                      {opt.label}
                    </Text>
                    {opt.hint ? <Text style={styles.sheetHint}>{opt.hint}</Text> : null}
                  </View>
                  {active ? <Check size={19} color={theme.amber} /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  footerSpinner: { paddingVertical: 16 },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.border,
    backgroundColor: t.backgroundElement,
  },
  sortLabel: { color: t.amber, fontSize: 13, fontWeight: '600' },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: t.backgroundRaised,
    borderTopWidth: 1,
    borderTopColor: t.border,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
  },
  sheetTitle: { color: t.textFaint, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    gap: 10,
  },
  sheetText: { flex: 1 },
  sheetLabel: { color: t.text, fontSize: 16 },
  sheetLabelActive: { color: t.amber, fontWeight: '700' },
  sheetHint: { color: t.textFaint, fontSize: 12, marginTop: 2 },
});
