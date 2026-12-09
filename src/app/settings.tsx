import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';

import { ScreenHeader } from '@/components/screen-header';
import { BUILD_STAMP } from '@/constants/build-stamp';
import { THEME_ORDER, themeById, type ThemeId, type ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatBytes, totalDownloadSize } from '@/services/downloads';
import {
  clearJournal,
  formatJournal,
  formatJournalExport,
  reloadJournal,
} from '@/services/playback-journal';
import { loadPrefs, setPref, type AlbumSize, type Prefs } from '@/services/prefs';
import { useDownloads } from '@/store/use-downloads';

/**
 * Settings = app functionality (the gear in the drawer header).
 * Every control here is wired to a real behavior:
 * - Prefer downloads: playback resolver checks local files first.
 * - Wi-Fi only downloads: the download service refuses otherwise.
 * - Album size: AlbumCard sizing everywhere (large default,
 *   compact = the original sizes), applied live via usePrefs.
 * - Storage row: jumps to the Downloads management screen.
 * - Playback diagnostics: read-only journal of the last 50
 *   interruption events (focus changes, fades, pauses, plays),
 *   with clear and export buttons, grouped at the bottom under
 *   "Advanced settings". Recorded by services/playback-journal.
 *   The viewer RE-READS the journal every time this screen gains
 *   focus and Export serializes the journal as it stands at
 *   press time (fix pass, 2026-12-08): the first version loaded
 *   once on mount and exported that snapshot forever, so the
 *   file he sent ended at the minute he had opened the screen.
 * Theme (Display section): three built themes — Midnight Vinyl,
 * Aurora Glass, Daylight Vinyl (light) — switched live app-wide
 * via the persisted `theme` pref and useTheme(); no restart.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [journalText, setJournalText] = useState<string>('');
  const [journalCount, setJournalCount] = useState(0);
  const entries = useDownloads((s) => s.entries);

  const refreshJournal = useCallback(() => {
    reloadJournal()
      .then((list) => {
        setJournalText(formatJournal(list));
        setJournalCount(list.length);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadPrefs().then(setPrefs).catch(() => {});
    refreshJournal();
  }, [refreshJournal]);

  // Re-read the journal every time the screen gains focus — a
  // mount-time snapshot goes stale the moment the playback
  // service records anything new (which is precisely when he
  // comes here to look).
  useFocusEffect(refreshJournal);

  async function clearDiagnostics() {
    await clearJournal();
    setJournalText(formatJournal([]));
    setJournalCount(0);
  }

  async function toggle<K extends 'preferDownloads' | 'wifiOnlyDownloads'>(
    key: K,
    value: boolean,
  ) {
    await setPref(key, value);
    setPrefs((p) => (p ? { ...p, [key]: value } : p));
  }

  async function chooseAlbumSize(value: AlbumSize) {
    await setPref('albumSize', value);
    setPrefs((p) => (p ? { ...p, albumSize: value } : p));
  }

  async function chooseTheme(value: ThemeId) {
    await setPref('theme', value);
    setPrefs((p) => (p ? { ...p, theme: value } : p));
  }

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const downloadCount = Object.keys(entries).length;

  /**
   * Share the journal as TEXT through the system share sheet
   * (send it anywhere, or copy it). Two honesty fixes over the
   * first version (2026-12-08 fix pass): the entries are re-read
   * from storage AT PRESS TIME via reloadJournal — never the
   * viewer snapshot — and the payload is the text itself, not a
   * cache-directory file URI: the .txt share silently failed to
   * reach him (the receiving side never got the file), while a
   * text payload has no file to lose. expo-sharing is not
   * installed and no new dependency is warranted for this.
   */
  async function exportDiagnostics() {
    try {
      const list = await reloadJournal();
      if (list.length === 0) return;
      await Share.share({
        message: formatJournalExport(list, version, new Date()),
        title: 'Scraftie playback diagnostics',
      });
      // Keep the viewer in step with what was just exported.
      setJournalText(formatJournal(list));
      setJournalCount(list.length);
    } catch {}
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Settings" back />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.section}>Playback & downloads</Text>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Prefer downloaded copies</Text>
            <Text style={styles.rowSub}>
              When a track is downloaded, play the file on this phone instead of streaming.
            </Text>
          </View>
          <Switch
            value={prefs?.preferDownloads ?? true}
            onValueChange={(v) => void toggle('preferDownloads', v)}
            trackColor={{ true: theme.amberDim, false: theme.switchOffTrack }}
            thumbColor={prefs?.preferDownloads ? theme.amber : theme.textSecondary}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Wi-Fi only downloads</Text>
            <Text style={styles.rowSub}>
              Refuse downloads unless the connection is Wi-Fi or Ethernet.
            </Text>
          </View>
          <Switch
            value={prefs?.wifiOnlyDownloads ?? false}
            onValueChange={(v) => void toggle('wifiOnlyDownloads', v)}
            trackColor={{ true: theme.amberDim, false: theme.switchOffTrack }}
            thumbColor={prefs?.wifiOnlyDownloads ? theme.amber : theme.textSecondary}
          />
        </View>

        <Pressable style={styles.row} onPress={() => router.push('/downloads')}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Downloaded storage</Text>
            <Text style={styles.rowSub}>
              {downloadCount} tracks · {formatBytes(totalDownloadSize(entries))} — manage
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Text style={styles.section}>Display</Text>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Album size</Text>
            <Text style={styles.rowSub}>
              How big album artwork renders in rows and grids. Applies everywhere, right away.
            </Text>
          </View>
          <View style={styles.segment}>
            {(
              [
                { value: 'large', label: 'Large' },
                { value: 'compact', label: 'Compact' },
              ] as { value: AlbumSize; label: string }[]
            ).map((opt) => {
              const active = (prefs?.albumSize ?? 'large') === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.segmentOption, active && styles.segmentOptionActive]}
                  onPress={() => void chooseAlbumSize(opt.value)}>
                  <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Theme</Text>
            <Text style={styles.rowSub}>
              Applies everywhere, right away — including this screen. The logo swaps to its
              black variant on the light theme.
            </Text>
          </View>
        </View>
        {THEME_ORDER.map((id) => {
          const palette = themeById(id);
          const active = theme.id === id;
          return (
            <Pressable
              key={id}
              style={[styles.themeRow, active && styles.themeRowActive]}
              onPress={() => void chooseTheme(id)}>
              <View style={styles.swatchRow}>
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: palette.background, borderColor: palette.border },
                  ]}
                />
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: palette.backgroundElement, borderColor: palette.border },
                  ]}
                />
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: palette.amber, borderColor: palette.border },
                  ]}
                />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, active && styles.amberText]}>
                  {palette.name}
                  {active ? ' — active' : ''}
                </Text>
                <Text style={styles.rowSub}>{palette.tagline}</Text>
              </View>
              {active ? <Text style={styles.chevron}>✓</Text> : null}
            </Pressable>
          );
        })}

        <Text style={styles.section}>Advanced settings</Text>
        <Text style={styles.rowSub}>
          Playback diagnostics: the last 50 interruption events the playback service saw
          and what it did about them — focus changes from other apps, fades, pauses,
          plays. If music ever pauses (or refuses to) unexpectedly, this is the ground
          truth — long-press to select and copy it, or export it below. The list
          refreshes every time you open this screen.
        </Text>
        <View style={styles.journalBox}>
          <ScrollView nestedScrollEnabled>
            <Text selectable style={styles.journalText}>
              {journalText}
            </Text>
          </ScrollView>
        </View>
        <Pressable
          style={[styles.row, journalCount === 0 && styles.rowDisabled]}
          disabled={journalCount === 0}
          onPress={() => void exportDiagnostics()}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Export diagnostics</Text>
            <Text style={styles.rowSub}>
              {journalCount === 0
                ? 'Nothing to export yet — the journal is empty.'
                : 'Send the current journal as text, anywhere.'}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
        <Pressable style={styles.row} onPress={() => void clearDiagnostics()}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Clear diagnostics</Text>
            <Text style={styles.rowSub}>Empty the journal and start recording fresh.</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Text style={styles.section}>About</Text>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Build</Text>
            <Text style={styles.rowSub}>
              {BUILD_STAMP} · app v{version}. Every delivery bumps the stamp, so a recording
              or a log can always be matched to the build that produced it.
            </Text>
          </View>
        </View>
        <Text style={styles.about}>
          Scraftie Music v{version} — your library, your server. Self-hosted Navidrome client
          over your private tailnet; nothing leaves your own infrastructure.
        </Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (t: ThemePalette) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent', paddingTop: 36 },
  content: { padding: 20, gap: 4 },
  section: {
    color: t.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 18,
    marginBottom: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowDisabled: { opacity: 0.45 },
  rowText: { flex: 1 },
  rowTitle: { color: t.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: t.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 2 },
  amberText: { color: t.amber },
  segment: {
    flexDirection: 'row',
    gap: 3,
    padding: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: t.border,
    backgroundColor: t.backgroundElement,
  },
  segmentOption: { paddingVertical: 6, paddingHorizontal: 13, borderRadius: 6 },
  segmentOptionActive: { backgroundColor: t.backgroundSelected },
  segmentLabel: { color: t.textSecondary, fontSize: 13, fontWeight: '600' },
  segmentLabelActive: { color: t.amber },
  chevron: { color: t.amber, fontSize: 22 },
  about: { color: t.textSecondary, fontSize: 13, lineHeight: 19 },
  journalBox: {
    maxHeight: 220,
    borderWidth: 1,
    borderColor: t.border,
    borderRadius: 9,
    backgroundColor: t.backgroundElement,
    padding: 10,
    marginTop: 4,
  },
    journalText: { color: t.textSecondary, fontSize: 11, lineHeight: 16 },
    themeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    themeRowActive: { borderColor: t.cardBorder, backgroundColor: t.amberWash },
    swatchRow: { flexDirection: 'row', gap: 5 },
    swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  });
