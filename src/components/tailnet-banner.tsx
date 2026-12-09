import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { refreshTailnetStatus, startTailnet } from '@/services/tailnet';
import {
  getTailnetStatus,
  subscribeTailnet,
  type TailnetStatus,
} from '@/services/tailnet-state';

/**
 * Embedded Tailscale node status.
 *
 * - First run ever: the node has never signed in — shows the one-time
 *   sign-in. One tap opens Tailscale sign-in in the browser; after the
 *   user approves this device, the banner never appears again and the
 *   node connects automatically on startup.
 * - Node failed to start: shows the error and a retry button, instead
 *   of failing silently (a silent failure looks exactly like a bad
 *   server address at login time).
 * - Node up: renders nothing.
 */
export function TailnetBanner() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [status, setStatus] = useState<TailnetStatus>(getTailnetStatus());

  useEffect(() => subscribeTailnet(setStatus), []);

  if (status.started) return null;

  const retry = async () => {
    await startTailnet();
    await refreshTailnetStatus();
  };

  if (status.needsAuth && status.authURL) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.text}>
          One-time setup: sign this phone into your tailnet so the built-in
          Tailscale can reach your server.
        </Text>
        <View style={styles.row}>
          <Pressable
            style={styles.button}
            onPress={() => Linking.openURL(status.authURL!)}>
            <Text style={styles.buttonText}>Sign in to Tailscale</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={retry}>
            <Text style={styles.secondaryText}>Done — retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (status.error) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.text}>
          Built-in Tailscale didn't start: {status.error}
        </Text>
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={retry}>
            <Text style={styles.buttonText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>Starting built-in Tailscale…</Text>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  wrap: { backgroundColor: t.backgroundSelected, padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: t.amberDim },
  text: { color: t.text, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  button: { backgroundColor: t.amber, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  buttonText: { color: t.onAccent, fontSize: 14, fontWeight: '700' },
  secondary: { paddingHorizontal: 8, paddingVertical: 9 },
  secondaryText: { color: t.amber, fontSize: 14, fontWeight: '600' },
});
