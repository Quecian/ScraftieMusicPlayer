import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ScreenHeader } from '@/components/screen-header';
import { VinylDisc } from '@/components/vinyl-disc';
import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clearSession } from '@/lib/subsonic';
import { loadPrefs, setPref } from '@/services/prefs';
import { useStore } from '@/store/use-store';

/**
 * Profile = personalized settings (reached by tapping the drawer's
 * profile header). Who you are in the app: display name, account and
 * server identity, sign out. App *functionality* lives in Settings
 * (the gear), per the drawer spec's deliberate split.
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const session = useStore((s) => s.session);
  const setSession = useStore((s) => s.setSession);
  const [displayName, setDisplayName] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadPrefs().then((p) => setDisplayName(p.displayName)).catch(() => {});
  }, []);

  async function save() {
    await setPref('displayName', displayName.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function onLogout() {
    await clearSession();
    setSession(null);
  }

  const shownName = displayName.trim() || session?.username || 'Scraftie listener';

  return (
    <View style={styles.container}>
      <ScreenHeader title="Profile" back />
      <View style={styles.content}>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{shownName.slice(0, 1).toUpperCase()}</Text>
          </View>
          <VinylDisc size={34} />
        </View>

        <Text style={styles.label}>Display name</Text>
        <TextInput
          style={styles.input}
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={session?.username ?? 'Your name'}
          placeholderTextColor={theme.textFaint}
          autoCapitalize="words"
          autoCorrect={false}
        />
        <Text style={styles.hint}>
          Shown in the drawer header. Leave blank to use your Navidrome username.
        </Text>
        <Pressable style={styles.saveButton} onPress={() => void save()}>
          <Text style={styles.saveText}>{saved ? 'Saved ✓' : 'Save'}</Text>
        </Pressable>

        <View style={styles.divider} />

        <Text style={styles.label}>Account</Text>
        <Text style={styles.value}>Username: {session?.username ?? '—'}</Text>
        <Text style={styles.value}>Server: {session?.server ?? '—'}</Text>
        <Text style={styles.hint}>
          Your password is never stored — only a salted token in encrypted secure storage.
          The session signs out automatically after a week of inactivity.
        </Text>

        <Pressable style={styles.logoutButton} onPress={() => void onLogout()}>
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  content: { padding: 20, gap: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: t.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: t.onAccent, fontSize: 26, fontWeight: '800' },
  label: { color: t.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 12, textTransform: 'uppercase', letterSpacing: 0.6 },
  input: {
    backgroundColor: t.backgroundElement,
    color: t.text,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1,
    borderColor: t.border,
    marginTop: 4,
  },
  hint: { color: t.textFaint, fontSize: 12, lineHeight: 17 },
  value: { color: t.text, fontSize: 15, marginTop: 2 },
  saveButton: {
    backgroundColor: t.amber,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  saveText: { color: t.onAccent, fontSize: 15, fontWeight: '700' },
  divider: { height: 1, backgroundColor: t.border, marginVertical: 16 },
  logoutButton: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 18,
    borderWidth: 1,
    borderColor: t.danger,
  },
  logoutText: { color: t.danger, fontSize: 15, fontWeight: '600' },
});
