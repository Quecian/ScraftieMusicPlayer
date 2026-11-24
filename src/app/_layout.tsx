import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { MiniPlayer } from '@/components/mini-player';
import { TailnetBanner } from '@/components/tailnet-banner';
import { loadSession } from '@/lib/subsonic';
import { setupPlayer } from '@/services/playback';
import { EMBEDDED_NODE_AUTO_START, startTailnet } from '@/services/tailnet';
import { useStore } from '@/store/use-store';


SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const setSession = useStore((s) => s.setSession);
  const setRestoring = useStore((s) => s.setRestoring);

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

  return (
    <View style={styles.root}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#111' },
          headerTintColor: '#fff',
          contentStyle: { backgroundColor: '#111' },
        }}>
        <Stack.Screen name="index" options={{ title: 'Scraftie Music' }} />
        <Stack.Screen name="album/[id]" options={{ title: 'Album' }} />
        <Stack.Screen name="player" options={{ title: 'Now Playing' }} />
      </Stack>
      <TailnetBanner />
      <MiniPlayer />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#111' },
});
