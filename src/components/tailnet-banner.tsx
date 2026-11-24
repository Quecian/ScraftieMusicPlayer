import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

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

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#2a2118', padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: '#4a3a20' },
  text: { color: '#f0d9a8', fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  button: { backgroundColor: '#208aef', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  secondary: { paddingHorizontal: 8, paddingVertical: 9 },
  secondaryText: { color: '#8ab8ff', fontSize: 14, fontWeight: '600' },
});
