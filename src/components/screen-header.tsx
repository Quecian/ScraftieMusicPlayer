import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { ChevronLeft, Menu } from 'lucide-react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/store/use-store';

const LOGO_LIGHT_MARK = require('../../assets/images/logo-header.png');
const LOGO_DARK_MARK = require('../../assets/images/logo-header-black.png');

/**
 * Shared in-app top bar (the Stack header is hidden app-wide).
 * Left: hamburger (opens the drawer) on root screens; on `back`
 * screens, the back chevron AND a hamburger beside it — detail
 * screens (album / playlist / section / ...) used to show only
 * the chevron, which made the drawer unreachable from them.
 * The mark beside the buttons is HIS logo (the CPR mark — a
 * tight-cropped full-strength rendering of his mark, rendered
 * untinted: the mark's color is its own) and it goes Home. The
 * theme system (2026-12-08) swaps the asset VARIANT by palette:
 * the white mark (logo-header.png) on dark themes, the black mark
 * (logo-header-black.png, same geometry) on the light theme —
 * driven by theme.logoVariant, never by a tint.
 * tapping it from anywhere lands on '/' (his ruling, 2026-12-07).
 * It replaced the generic VinylDisc that used to sit here;
 * VinylDisc itself lives on (connect screen, profile). The
 * drawer's footer brand row carries this same logo (tap = Home).
 * NOTE: logo-glow.png is NOT his logo — it is the blue
 * glow orb used behind the animated splash icon; it sat here
 * briefly by mistake (fixed 2026-12-08).
 */
export function ScreenHeader({
  title,
  back,
  right,
}: {
  title: string;
  back?: boolean;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const setDrawerOpen = useStore((s) => s.setDrawerOpen);
  const pathname = usePathname();
  const goHome = () => {
    if (pathname !== '/') router.navigate('/');
  };
  return (
    <View style={styles.row}>
      {back ? (
        <>
          <Pressable hitSlop={10} onPress={() => router.back()} style={styles.button}>
            <ChevronLeft size={24} color={theme.amber} />
          </Pressable>
          <Pressable hitSlop={10} onPress={() => setDrawerOpen(true)} style={styles.button}>
            <Menu size={23} color={theme.amber} />
          </Pressable>
        </>
      ) : (
        <Pressable hitSlop={10} onPress={() => setDrawerOpen(true)} style={styles.button}>
          <Menu size={23} color={theme.amber} />
        </Pressable>
      )}
      <Pressable hitSlop={8} onPress={goHome} style={styles.logoButton}>
        <Image
          source={theme.logoVariant === 'dark-mark' ? LOGO_DARK_MARK : LOGO_LIGHT_MARK}
          style={styles.logo}
        />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const createStyles = (t: ThemePalette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
    },
    button: { padding: 4 },
    // The logo assets are tight-cropped to the mark itself, so the
    // 30px box is all mark — it reads at full strength.
    logoButton: { padding: 1 },
    // No tintColor, ever: the variant asset carries the mark's own
    // color for the active theme (white on dark, black on light).
    logo: { width: 30, height: 30 },
    title: { color: t.text, fontSize: 19, fontWeight: '700', flex: 1 },
    right: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  });
