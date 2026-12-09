import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ThemePalette } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The Midnight Vinyl mark: concentric grooves with an amber label.
 * Pure Views — no image asset needed, scales to any size.
 */
export function VinylDisc({ size = 44 }: { size?: number }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const groove = (inset: number, color: string, width = 1) => ({
    position: 'absolute' as const,
    top: inset,
    left: inset,
    right: inset,
    bottom: inset,
    borderRadius: 999,
    borderWidth: width,
    borderColor: color,
  });
  const label = size * 0.36;
  return (
    <View
      style={[
        styles.disc,
        { width: size, height: size, borderRadius: size / 2 },
      ]}>
      <View style={groove(size * 0.08, '#2A251F')} />
      <View style={groove(size * 0.16, '#241F19')} />
      <View style={groove(size * 0.24, '#2A251F')} />
      <View
        style={[
          styles.label,
          {
            width: label,
            height: label,
            borderRadius: label / 2,
            top: (size - label) / 2,
            left: (size - label) / 2,
          },
        ]}>
        <View style={styles.spindle} />
      </View>
    </View>
  );
}

const createStyles = (t: ThemePalette) => StyleSheet.create({
  disc: { backgroundColor: '#0D0B09', borderWidth: 1, borderColor: '#33291D' },
  label: { position: 'absolute', backgroundColor: t.amber, alignItems: 'center', justifyContent: 'center' },
  spindle: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#0A0908' },
});
