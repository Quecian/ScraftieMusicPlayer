import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

/**
 * The theme's full background treatment, in two placements that
 * share the one rendering below:
 *
 * - ScreenBackground (root): applied once in the root layout
 *   behind everything — the stack, the sheets, the drawer — as
 *   the outermost guarantee that something opaque is always
 *   painted.
 * - ScreenBackdrop (per screen): the SAME treatment painted
 *   inside every screen by the Stack's screenLayout (navigation
 *   pass, 2026-12-08). This is the placement that kills the
 *   screen merge: the backdrop is part of the screen's own view
 *   hierarchy, so it slides in WITH the screen and covers the
 *   previous screen completely from the transition's first
 *   frame, in every state (loading, error, data). Before this,
 *   screens deliberately painted no background of their own and
 *   inherited the root backdrop — which left the previous
 *   screen's content visible through the incoming one wherever
 *   its content had not painted yet.
 *
 * Per theme (theme system, 2026-12-08):
 * - Midnight Vinyl: the procedurally generated theme background
 *   image (matte black, warm amber bokeh pooled low in the frame) —
 *   unchanged from the original design.
 * - Aurora Glass: its filed navy-teal gradient, rendered as a CSS
 *   gradient on the root view (the same experimental_backgroundImage
 *   technique the animated splash icon uses). The dark matte image
 *   does NOT sit under it.
 * - Daylight Vinyl (light): its own warm ivory gradient (paper
 *   light at the top, deeper parchment low in the frame). The dark
 *   matte image does NOT sit under the light theme.
 */
function BackdropTreatment() {
  const theme = useTheme();

  if (theme.id === 'midnight-vinyl') {
    return (
      <Image
        source={require('../../assets/images/theme-background.png')}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        fadeDuration={0}
      />
    );
  }
  return null;
}

function backdropStyle(theme: ReturnType<typeof useTheme>) {
  if (theme.id === 'midnight-vinyl') {
    return { backgroundColor: theme.background };
  }
  return {
    backgroundColor: theme.background,
    experimental_backgroundImage: `linear-gradient(180deg, ${theme.gradientFrom}, ${theme.gradientTo})`,
  };
}

export function ScreenBackground({ children }: { children: ReactNode }) {
  const theme = useTheme();

  return (
    <View style={[styles.root, backdropStyle(theme)]}>
      <BackdropTreatment />
      {children}
    </View>
  );
}

/**
 * Per-screen backdrop: an absolute-fill painting of the theme
 * treatment behind the screen's content. The content wrapper is
 * flex:1 and paints nothing itself, so the treatment shows
 * through the screen's own transparent roots exactly as it did
 * when only the root backdrop existed — except now it belongs to
 * THIS screen and travels with it.
 */
export function ScreenBackdrop({ children }: { children: ReactNode }) {
  const theme = useTheme();

  return (
    <View style={styles.root}>
      <View style={[StyleSheet.absoluteFill, backdropStyle(theme)]}>
        <BackdropTreatment />
      </View>
      <View style={styles.root}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
