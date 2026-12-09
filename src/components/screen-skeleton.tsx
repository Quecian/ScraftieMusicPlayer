import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { SectionKind } from '@/services/home-sections';

/**
 * Skeletons (navigation pass, 2026-12-08 — his floor: "when a
 * screen's content is not ready, show a skeleton in the theme,
 * never the previous screen bleeding through"). Static blocks in
 * theme surface tokens approximating the layout that is coming:
 * square grids for album/artist grids, rows for lists, a cover
 * block plus text lines for detail screens, section blocks for
 * Home.
 *
 * NO animation of any kind — no fade-in, no shimmer, no animated
 * opacity. The app just removed a Reanimated opacity/layout
 * conflict (queue list fix pass); a skeleton that animates
 * opacity would reintroduce that family. These render identically
 * on the first frame and every frame after, inside the screen's
 * opaque root, over the per-screen backdrop.
 */

function Block({
  width,
  height,
  radius = 6,
  flex,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  flex?: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View
      style={[
        styles.block,
        { height, borderRadius: radius },
        width != null ? { width } : null,
        flex != null ? { flex } : null,
      ]}
    />
  );
}

/** Two-column grid of square cover blocks with title/artist lines. */
export function SkeletonGrid({ count = 6 }: { count?: number }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const items = Array.from({ length: count }, (_, i) => i);
  return (
    <View style={styles.grid}>
      {items.map((i) => (
        <View key={i} style={styles.gridCell}>
          <View style={styles.gridArt} />
          <Block width="82%" height={13} radius={4} />
          <Block width="58%" height={11} radius={4} />
        </View>
      ))}
    </View>
  );
}

/**
 * List rows: an optional avatar block (circle or square) plus two
 * text lines and a short trailing block — the shape shared by the
 * Artists, Playlists, Radio, Search, and song-row lists.
 */
export function SkeletonRows({
  count = 8,
  avatar = 'circle',
  avatarSize = 46,
}: {
  count?: number;
  avatar?: 'circle' | 'square' | 'none';
  avatarSize?: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const items = Array.from({ length: count }, (_, i) => i);
  return (
    <View style={styles.rows}>
      {items.map((i) => (
        <View key={i} style={styles.row}>
          {avatar !== 'none' ? (
            <View
              style={[
                styles.block,
                {
                  width: avatarSize,
                  height: avatarSize,
                  borderRadius: avatar === 'circle' ? avatarSize / 2 : 8,
                },
              ]}
            />
          ) : null}
          <View style={styles.rowLines}>
            <Block width="62%" height={14} radius={4} />
            <Block width="38%" height={11} radius={4} />
          </View>
          <Block width={30} height={11} radius={4} />
        </View>
      ))}
    </View>
  );
}

/**
 * Detail screens (album / playlist / artist): a centered cover
 * block, title and meta lines, an action-pill row, then song rows.
 */
export function SkeletonDetail({
  artSize = 220,
  round = false,
  rows = 5,
}: {
  artSize?: number;
  round?: boolean;
  rows?: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const items = Array.from({ length: rows }, (_, i) => i);
  return (
    <View>
      <View style={styles.detailHeader}>
        <View
          style={[
            styles.block,
            { width: artSize, height: artSize, borderRadius: round ? artSize / 2 : 12 },
          ]}
        />
        <Block width="55%" height={20} radius={5} />
        <Block width="38%" height={14} radius={4} />
        <Block width="30%" height={12} radius={4} />
        <View style={styles.detailActions}>
          <Block width={120} height={38} radius={19} />
          <Block width={120} height={38} radius={19} />
        </View>
      </View>
      <View style={styles.rows}>
        {items.map((i) => (
          <View key={i} style={styles.row}>
            <View style={styles.rowLines}>
              <Block width="58%" height={14} radius={4} />
              <Block width="34%" height={11} radius={4} />
            </View>
            <Block width={30} height={11} radius={4} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** One Home section while its data is still in flight. */
export function SectionSkeleton({ kind }: { kind: SectionKind }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Block width="42%" height={16} radius={4} />
      </View>
      {kind === 'albums' ? (
        <View style={styles.sectionCards}>
          <View style={styles.sectionCard} />
          <View style={styles.sectionCard} />
          <View style={styles.sectionCard} />
        </View>
      ) : kind === 'artists' ? (
        <View style={styles.sectionCards}>
          <View style={styles.sectionCircle} />
          <View style={styles.sectionCircle} />
          <View style={styles.sectionCircle} />
          <View style={styles.sectionCircle} />
        </View>
      ) : (
        <View style={styles.sectionTracks}>
          <Block height={50} radius={8} />
          <Block height={50} radius={8} />
          <Block height={50} radius={8} />
          <Block height={50} radius={8} />
          <Block height={50} radius={8} />
        </View>
      )}
    </View>
  );
}

/** The whole Home scroll while sections stream in. */
export function SkeletonSections({ kinds }: { kinds: SectionKind[] }) {
  return (
    <View>
      {kinds.map((kind, i) => (
        <SectionSkeleton key={i} kind={kind} />
      ))}
    </View>
  );
}

const createStyles = (t: ThemePalette) =>
  StyleSheet.create({
    block: { backgroundColor: t.backgroundElement },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      padding: 12,
      gap: 12,
    },
    gridCell: { width: '48%', gap: 7 },
    gridArt: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: 10,
      backgroundColor: t.backgroundElement,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    rows: { paddingTop: 6 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 9,
    },
    rowLines: { flex: 1, gap: 7 },
    detailHeader: { alignItems: 'center', padding: 20, gap: 10 },
    detailActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
    section: { paddingBottom: 6 },
    sectionHeader: { paddingHorizontal: 12, paddingTop: 18, paddingBottom: 10 },
    sectionCards: { flexDirection: 'row', gap: 12, paddingHorizontal: 12 },
    sectionCard: {
      flex: 1,
      aspectRatio: 1,
      borderRadius: 10,
      backgroundColor: t.backgroundElement,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    sectionCircle: {
      width: 76,
      height: 76,
      borderRadius: 38,
      backgroundColor: t.backgroundElement,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    sectionTracks: { paddingHorizontal: 12, gap: 8 },
  });
