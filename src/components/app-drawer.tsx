import { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInLeft, SlideOutLeft } from 'react-native-reanimated';
import { router, usePathname } from 'expo-router';
import {
  Clock,
  Disc3,
  Download,
  ListMusic,
  Mic,
  Radio,
  Settings,
  Sparkles,
} from 'lucide-react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { loadPrefs } from '@/services/prefs';

import { useStore } from '@/store/use-store';

const LOGO_LIGHT_MARK = require('../../assets/images/logo-header.png');
const LOGO_DARK_MARK = require('../../assets/images/logo-header-black.png');

/**
 * Hamburger drawer (spec v7): no bottom tab bar anywhere in the app.
 * Profile header at top — tapping avatar/name opens Profile
 * (personalized settings); the gear at the right of the same row
 * opens Settings (app functionality). In the options list, the
 * highlight follows the current route (it used to be pinned to
 * Playlists by design-board fiat, which read as a false "you are
 * here"). Social grid pinned at the bottom: 2 rows x 3,
 * alphabetical, icons smaller than menu icons.
 */

const OPTIONS = [
  { label: 'Artists', icon: Mic, route: '/artists' },
  { label: 'Albums', icon: Disc3, route: '/albums' },
  { label: 'Playlists', icon: ListMusic, route: '/playlists' },
  { label: 'Radio Stations', icon: Radio, route: '/radio' },
  { label: 'Recently Played', icon: Clock, route: '/recently-played' },
  { label: 'Recently Added', icon: Sparkles, route: '/recently-added' },
  { label: 'Downloads', icon: Download, route: '/downloads' },
] as const;

// Community row from the design board. No personal profile URLs were
// ever provided for these, so each opens the service's public home —
// swap in real profile URLs here when they exist.
const SOCIALS = [
  { label: 'Discord', short: 'Di', url: 'https://discord.com' },
  { label: 'Facebook', short: 'Fa', url: 'https://facebook.com' },
  { label: 'GitHub', short: 'Gi', url: 'https://github.com' },
  { label: 'TikTok', short: 'Ti', url: 'https://tiktok.com' },
  { label: 'Twitter', short: 'Tw', url: 'https://twitter.com' },
  { label: 'YouTube', short: 'Yo', url: 'https://youtube.com' },
] as const;

export function AppDrawer() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const open = useStore((s) => s.drawerOpen);
  const setOpen = useStore((s) => s.setDrawerOpen);
  const session = useStore((s) => s.session);
  const pathname = usePathname();
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (open) {
      loadPrefs().then((p) => setDisplayName(p.displayName)).catch(() => {});
    }
  }, [open ]);

  if (!open) return null;

  const name = displayName.trim() || session?.username || 'Scraftie';
  const close = () => setOpen(false);
  const go = (route: string) => {
    close();
    if (pathname !== route) router.push(route as never);
  };

  return (
    <View style={styles.root}>
      <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
      </Animated.View>
      <Animated.View
        entering={SlideInLeft.duration(200)}
        exiting={SlideOutLeft.duration(180)}
        style={styles.panel}>
        {/* Profile header */}
        <View style={styles.profileRow}>
          <Pressable style={styles.profileMain} onPress={() => go('/profile')}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={styles.profileText}>
              <Text style={styles.profileName} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.profileSub} numberOfLines={1}>
                {session ? `Connected · ${session.username}` : 'Not connected'}
              </Text>
            </View>
          </Pressable>
          <Pressable hitSlop={10} onPress={() => go('/settings')} style={styles.gear}>
            <Settings size={22} color={theme.amber} />
          </Pressable>
        </View>

        <View style={styles.divider} />

        {/* Options */}
        <View style={styles.options}>
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            // Highlight = "you are here": only the option whose route
            // IS the current route lights up. No option points at
            // Home ('/') — Albums has its own screen (/albums) since
            // 2026-12-07 — so Home lights nothing, and neither do
            // detail/unlisted routes (album, playlist, section,
            // search, ...), which match no option exactly.
            const active = pathname === opt.route;
            return (
              <Pressable
                key={opt.label}
                onPress={() => go(opt.route)}
                style={[styles.optionRow, active && styles.optionRowPrimary]}>
                {active ? <View style={styles.optionBar} /> : null}
                <Icon size={21} color={active ? theme.amber : theme.textSecondary} />
                <Text style={[styles.optionLabel, active && styles.optionLabelPrimary]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.spacer} />

        {/* Social / community grid */}
        <View style={styles.socialGrid}>
          {SOCIALS.map((s) => (
            <Pressable
              key={s.label}
              style={styles.socialCell}
              onPress={() => Linking.openURL(s.url).catch(() => {})}>
              <View style={styles.socialCircle}>
                <Text style={styles.socialShort}>{s.short}</Text>
              </View>
              <Text style={styles.socialLabel}>{s.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Brand row: HIS logo (untinted, same mark as every
            ScreenHeader; variant swaps with theme brightness —
            white mark on dark themes, black mark on the light
            theme), tap goes Home and closes the drawer. It lives
            here rather than beside the profile: the header row
            already carries the amber avatar disc, and a second disc
            beside it would crowd the name/gear row — the footer is
            the drawer's brand spot. */}
        <Pressable hitSlop={8} onPress={() => go('/')} style={styles.brandRow}>
          <Image
            source={theme.logoVariant === 'dark-mark' ? LOGO_DARK_MARK : LOGO_LIGHT_MARK}
            style={styles.brandLogo}
          />
          <Text style={styles.brandText}>Your library, your server</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const createStyles = (t: ThemePalette) =>
  StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '78%',
    maxWidth: 320,
    backgroundColor: t.backgroundRaised,
    borderRightWidth: 1,
    borderRightColor: t.border,
    paddingTop: 52,
    paddingHorizontal: 18,
    paddingBottom: 20,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  profileMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: t.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: t.onAccent, fontSize: 19, fontWeight: '800' },
  profileText: { flex: 1 },
  profileName: { color: t.amber, fontSize: 19, fontWeight: '700' },
  profileSub: { color: t.textFaint, fontSize: 12, marginTop: 2 },
  gear: { padding: 6 },
  divider: { height: 1, backgroundColor: t.border, marginVertical: 18 },
  options: { gap: 2 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 8,
    position: 'relative',
  },
  optionRowPrimary: { backgroundColor: t.amberWash },
  optionBar: {
    position: 'absolute',
    left: 0,
    top: 6,
    bottom: 6,
    width: 3,
    borderRadius: 2,
    backgroundColor: t.amber,
  },
  optionLabel: { color: t.text, fontSize: 16 },
  optionLabelPrimary: { color: t.amber, fontWeight: '700' },
  spacer: { flex: 1 },
  socialGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14 },
  socialCell: { width: '33.33%', alignItems: 'center', paddingVertical: 7, gap: 5 },
  socialCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: t.amberDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialShort: { color: t.amber, fontSize: 13, fontWeight: '700' },
  socialLabel: { color: t.textSecondary, fontSize: 10 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  // Untinted, same rule as the ScreenHeader mark: the variant
  // asset carries the mark's own color for the active theme.
  brandLogo: { width: 18, height: 18 },
    brandText: { color: t.textFaint, fontSize: 11 },
  });
