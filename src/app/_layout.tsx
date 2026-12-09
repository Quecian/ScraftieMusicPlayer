import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';
import { Event, useTrackPlayerEvents } from 'react-native-track-player';

import { AppDrawer } from '@/components/app-drawer';
import { PlayerSheet } from '@/components/player-sheet';
import { ScreenBackdrop, ScreenBackground } from '@/components/screen-background';
import { TailnetBanner } from '@/components/tailnet-banner';
import { useTheme } from '@/hooks/use-theme';
import { getStarredSongs, loadSession, type Song } from '@/lib/subsonic';
import { loadRegistry } from '@/services/downloads';
import { getTrackMeta, setupPlayer } from '@/services/playback';
import { recordPlayed } from '@/services/recent';
import { EMBEDDED_NODE_AUTO_START, startTailnet } from '@/services/tailnet';
import { useDownloads } from '@/store/use-downloads';
import { useStore } from '@/store/use-store';

SplashScreen.preventAutoHideAsync();

/** Records every track that actually becomes active into local play history. */
function PlayHistoryRecorder() {
  const session = useStore((s) => s.session);
  useTrackPlayerEvents([Event.PlaybackActiveTrackChanged], (event) => {
    if (!session || !event.track) return;
    const t = event.track;
    // RNTP's Track doesn't carry albumId/coverArt; the playback
    // resolver stashed both in the track-meta map when the queue
    // was built, so history entries can point back at their album.
    const meta = getTrackMeta(String(t.id));
    const song: Song = {
      id: String(t.id),
      title: t.title ?? 'Unknown title',
      artist: t.artist ?? '',
      album: t.album ?? '',
      albumId: meta.albumId,
      coverArt: meta.coverArt,
      duration: t.duration,
    };
    void recordPlayed(song);
  });
  return null;
}

/** Loads server favorites + the download registry once a session exists. */
function SessionSync() {
  const session = useStore((s) => s.session);
  const setFavoriteIds = useStore((s) => s.setFavoriteIds);
  const refreshDownloads = useDownloads((s) => s.refresh);

  useEffect(() => {
    if (!session) return;
    void loadRegistry();
    void refreshDownloads();
    getStarredSongs(session)
      .then((songs) => setFavoriteIds(songs.map((s) => s.id)))
      .catch(() => {});
  }, [session, setFavoriteIds, refreshDownloads]);
  return null;
}

/**
 * Per-screen layout (navigation pass, 2026-12-08): every screen
 * in the Stack is wrapped in its own ScreenBackdrop, so the
 * theme's full background treatment is painted INSIDE the screen,
 * beneath its content, from the screen's first frame. The
 * backdrop is part of the screen's view hierarchy and slides
 * with it, which is what finally closes the screen merge: the
 * incoming screen is opaque by construction, in its loading,
 * error, and data states alike, instead of inheriting the root
 * backdrop through transparent roots while its content loads.
 * A real component (not an inline closure calling hooks) so the
 * backdrop's useTheme is an ordinary component render.
 */
function ScreenLayoutBackdrop({ children }: { children: React.ReactNode }) {
  return <ScreenBackdrop>{children}</ScreenBackdrop>;
}

export default function RootLayout() {
  const theme = useTheme();
  // CLAUDE ANIMATION EXPERIMENT (2026-12-08): the navigation
  // theme's background is the active theme's own background
  // token. RootLayout already re-renders when the theme changes
  // (useTheme above drives the root view's background color and
  // the status bar style the same way), so this follows the
  // theme live. The base is DarkTheme/DefaultTheme by palette
  // brightness so the theme's other colors stay sane; headers
  // are custom and nothing else here reads them.
  const navTheme = {
    ...(theme.isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.background,
    },
  };
  const setSession = useStore((s) => s.setSession);
  const setRestoring = useStore((s) => s.setRestoring);
  const setDrawerOpen = useStore((s) => s.setDrawerOpen);

  useEffect(() => {
    (async () => {
      try {
        if (EMBEDDED_NODE_AUTO_START) {
          await startTailnet();
        }
        await setupPlayer();
        const session = await loadSession();
        setSession(session);
      } catch {
        // No stored session or player already set up — the connect
        // screen handles the signed-out case.
      } finally {
        setRestoring(false);
        await SplashScreen.hideAsync();
      }
    })();
  }, [setSession, setRestoring]);

  // Left-edge swipe opens the drawer (Amazon Flex pattern). The
  // gesture lives on a narrow invisible strip at the screen edge so
  // it never competes with scrolling lists or the waveform.
  const edgeSwipe = Gesture.Pan()
    .activeOffsetX(14)
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      if (e.translationX > 36) runOnJS(setDrawerOpen)(true);
    });

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Status bar content follows the theme: light content on the
          dark themes, dark content on Daylight Vinyl. */}
      <StatusBar style={theme.statusBarStyle} />
      <ScreenBackground>
        <ThemeProvider value={navTheme}>
        <Stack
          screenLayout={({ children }) => (
            <ScreenLayoutBackdrop>{children}</ScreenLayoutBackdrop>
          )}
          screenOptions={{
            headerShown: false,
            // NAVIGATION PASS (2026-12-08), the permanent form of
            // the Claude animation experiment. The experiment set
            // animation 'none' + a themed contentStyle + a themed
            // navigation theme, and the merge died in device
            // frames. This pass keeps the themed contentStyle and
            // navigation theme as the outer guarantee, adds the
            // per-screen backdrops above (screenLayout), and
            // restores a real slide: 'slide_from_right'. That is
            // safe on the installed react-native-screens 4.30.1 —
            // verified in its Android source, not assumed:
            // FragmentTransactionKt maps SLIDE_FROM_RIGHT to
            // rns_slide_in_from_right / rns_slide_out_to_left
            // (and the mirrored pair on close), and those
            // resources are pure <translate> animations with NO
            // <alpha> element. The alpha fade that made the whole
            // incoming screen translucent lives in the DEFAULT
            // animation this Stack ran before the experiment
            // (rns_default_enter_in carries alpha 0 -> 1), which
            // is why no screen painting could have fixed the
            // merge while the default ran.
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: theme.background },
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="albums" />
          <Stack.Screen name="album/[id]" />
          <Stack.Screen name="artist/[id]" />
          <Stack.Screen name="player" />
          <Stack.Screen name="queue" />
          <Stack.Screen name="search" />
          <Stack.Screen name="section/[key]" />
          <Stack.Screen name="artists" />
          <Stack.Screen name="playlists" />
          <Stack.Screen name="playlist/[id]" />
          <Stack.Screen name="radio" />
          <Stack.Screen name="recently-played" />
          <Stack.Screen name="recently-added" />
          <Stack.Screen name="downloads" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="notification.click" />
        </Stack>
        </ThemeProvider>
        <TailnetBanner />
        {/* Mini player + player/queue sheets (Symfonium-style
            overlays; /player and /queue are route stubs now). */}
        <PlayerSheet />
        <AppDrawer />
        <GestureDetector gesture={edgeSwipe}>
          <View style={styles.edgeStrip} />
        </GestureDetector>
        <PlayHistoryRecorder />
        <SessionSync />
      </ScreenBackground>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  edgeStrip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 16,
    zIndex: 40,
  },
});
