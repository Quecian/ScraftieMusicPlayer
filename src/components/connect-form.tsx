import { useState } from 'react';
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

import { NAVIDROME_SERVER_URL } from '@/config/navidrome-server';
import { createSession, ping, saveSession } from '@/lib/subsonic';
import { useStore } from '@/store/use-store';

export function ConnectForm() {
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
      <Text style={styles.title}>Scraftie Music</Text>
      <Text style={styles.subtitle}>
        Log in to your Navidrome server. Your library, your server — nobody else's.
      </Text>


      <Text style={styles.label}>Username</Text>
      <TextInput
        style={styles.input}
        value={username}
        onChangeText={setUsername}
        placeholder="Navidrome username"
        placeholderTextColor="#777"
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
        placeholderTextColor="#777"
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
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Connect</Text>
        )}
      </Pressable>

      <Text style={styles.note}>
        Your password itself is not stored. The app stores a salted login token in the
        phone&apos;s encrypted secure storage.
      </Text>
      <View />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#111' },
  title: { color: '#fff', fontSize: 32, fontWeight: '700', marginBottom: 8 },
  subtitle: { color: '#aaa', fontSize: 15, lineHeight: 21, marginBottom: 24 },
  label: { color: '#ccc', fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: '#1e1e1e',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  error: { color: '#ff7b72', marginTop: 16, fontSize: 14, lineHeight: 20 },
  button: {
    backgroundColor: '#208aef',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  note: { color: '#777', fontSize: 12, lineHeight: 17, marginTop: 16 },
});
