import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { VinylDisc } from '@/components/vinyl-disc';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { NAVIDROME_SERVER_URL } from '@/config/navidrome-server';
import { createSession, ping, saveSession } from '@/lib/subsonic';
import { useStore } from '@/store/use-store';

/** Midnight Vinyl connect screen — replaces the old black/blue login. */
export function ConnectForm() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const setSession = useStore((s) => s.setSession);
  const server = NAVIDROME_SERVER_URL;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onConnect() {
    setError(null);
    if (!username.trim() || !password) {
      setError('Fill in username and password.');
      return;
    }
    setBusy(true);
    try {
      const session = createSession(server, username, password);
      await ping(session); // throws if the server / login is wrong
      await saveSession(session);
      setSession(session);
    } catch (e) {
      setError(
        e instanceof Error
          ? `Could not connect: ${e.message}. Check the address (Tailscale must be on) and your login.`
          : 'Could not connect. Check the address and your login.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.brand}>
        <VinylDisc size={84} />
        <Text style={styles.title}>Scraftie Music</Text>
        <Text style={styles.subtitle}>
          Log in to your Navidrome server. Your library, your server — nobody else&apos;s.
        </Text>
      </View>

      <Text style={styles.label}>Username</Text>
      <TextInput
        style={styles.input}
        value={username}
        onChangeText={setUsername}
        placeholder="Navidrome username"
        placeholderTextColor={theme.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
      />

      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        placeholder="Navidrome password"
        placeholderTextColor={theme.textFaint}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        onSubmitEditing={onConnect}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={[styles.button, busy && styles.buttonDisabled]}
        onPress={onConnect}
        disabled={busy}>
        {busy ? (
          <ActivityIndicator color={theme.onAccent} />
        ) : (
          <Text style={styles.buttonText}>Connect</Text>
        )}
      </Pressable>

      <Text style={styles.note}>
        Your password itself is not stored. The app stores a salted login token in the
        phone&apos;s encrypted secure storage.
      </Text>
    </KeyboardAvoidingView>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: 'transparent' },
  brand: { alignItems: 'center', marginBottom: 18 },
  title: { color: t.text, fontSize: 32, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  subtitle: { color: t.textSecondary, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  label: { color: t.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: t.backgroundElement,
    color: t.text,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1,
    borderColor: t.border,
  },
  error: { color: t.danger, marginTop: 16, fontSize: 14, lineHeight: 20 },
  button: {
    backgroundColor: t.amber,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: t.onAccent, fontSize: 17, fontWeight: '700' },
  note: { color: t.textFaint, fontSize: 12, lineHeight: 17, marginTop: 16 },
});
