import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Search } from 'lucide-react-native';

import { ConnectForm } from '@/components/connect-form';
import {
  AlbumSectionRow,
  ArtistSectionRow,
  SectionHeader,
  TrackCarousel,
} from '@/components/home-sections';
import { ScreenHeader } from '@/components/screen-header';
import { SectionSkeleton, SkeletonSections } from '@/components/screen-skeleton';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Session } from '@/lib/subsonic';
import {
  loadSection,
  SECTION_KINDS,
  SECTION_ORDER,
  type SectionData,
  type SectionKey,
  type SectionKind,
} from '@/services/home-sections';
import { useStore } from '@/store/use-store';

/**
 * Home (rebuilt 2026-11-28, DeGarrius's spec after the Symfonium
 * reference): NOT the Albums grid — a vertical scroll of titled,
 * horizontally swipeable sections, top 20 each, Midnight Vinyl
 * bordered cards. Tapping a section title opens its complete list
 * on /section/[key]. Albums keep their own full grid there (and on
 * the drawer's screens); the album sort sheet that used to live on
 * this screen went away with the grid.
 */
export default function HomeScreen() {
  const session = useStore((s) => s.session);
  const restoring = useStore((s) => s.restoring);
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  if (restoring) {
    // Session restore is the app's first paint: skeleton sections
    // in the opaque root (navigation pass, 2026-12-08), never a
    // spinner floating over whatever the stack had beneath.
    return (
      <View style={styles.container}>
        <ScreenHeader title="Home" />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <SkeletonSections kinds={RESTORE_SKELETON_KINDS} />
        </ScrollView>
      </View>
    );
  }
  if (!session) return <ConnectForm />;
  return <Home session={session} />;
}

const RESTORE_SKELETON_KINDS: SectionKind[] = ['tracks', 'albums', 'artists', 'albums'];

function isSectionEmpty(data: SectionData): boolean {
  return data.albums.length === 0 && data.songs.length === 0 && data.artists.length === 0;
}

function Home({ session }: { session: Session }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Sections stream in one by one (navigation pass, 2026-12-08):
  // every key starts pending and renders its own skeleton block
  // until ITS data lands, then swaps to the real section in
  // place, inside the screen's opaque root. A section that
  // resolves empty renders nothing, exactly as before. The old
  // shape waited for ALL sections behind one centered spinner,
  // so the screen showed a spinner (and, before the per-screen
  // backdrops, whatever was beneath it) until the slowest source
  // answered. A run id keeps a stale load from landing after a
  // refresh restarts the stream.
  const [pending, setPending] = useState<SectionKey[]>(SECTION_ORDER);
  const [loaded, setLoaded] = useState<Partial<Record<SectionKey, SectionData | null>>>({});
  const [refreshing, setRefreshing] = useState(false);
  const runRef = useRef(0);

  const load = useCallback(async () => {
    const run = ++runRef.current;
    setPending(SECTION_ORDER);
    setLoaded({});
    await Promise.all(
      SECTION_ORDER.map(async (key) => {
        const data = await loadSection(session, key, false).catch(() => null);
        if (runRef.current !== run) return;
        setLoaded((prev) => ({ ...prev, [key]: data }));
        setPending((prev) => prev.filter((k) => k !== key));
      }),
    );
    if (runRef.current === run) setRefreshing(false);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const anyVisible = SECTION_ORDER.some((key) => {
    const data = loaded[key];
    return data != null && !isSectionEmpty(data);
  });

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Home"
        right={
          <Pressable
            hitSlop={8}
            style={styles.headerButton}
            onPress={() => router.push('/search')}>
            <Search size={20} color={theme.text} />
          </Pressable>
        }
      />

      {/* No fake search bar here (his ruling, 2026-12-08): the
          header's search icon above already opens /search, and
          one door is enough. */}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={theme.amber}
          />
        }>
        {SECTION_ORDER.map((key) => {
          if (pending.includes(key)) {
            return <SectionSkeleton key={key} kind={SECTION_KINDS[key]} />;
          }
          const section = loaded[key];
          if (section == null || isSectionEmpty(section)) return null;
          return (
            <View key={section.key}>
              <SectionHeader section={section} />
              {section.kind === 'albums' ? (
                <AlbumSectionRow session={session} section={section} />
              ) : section.kind === 'artists' ? (
                <ArtistSectionRow session={session} section={section} />
              ) : (
                // Every track section is the shared paged carousel
                // (his ruling, 2026-12-07) — Most Played included.
                <TrackCarousel session={session} section={section} />
              )}
            </View>
          );
        })}
        {pending.length === 0 && !anyVisible ? (
          <Text style={styles.hint}>
            Nothing to show yet — play a song or star a favorite and this page fills in.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  headerButton: { padding: 6 },
  scrollContent: { paddingBottom: 28 },
  hint: {
    color: t.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 24,
    paddingTop: 32,
  },
});
