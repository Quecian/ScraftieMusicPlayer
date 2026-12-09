import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';

import { useTheme } from '@/hooks/use-theme';

const BAR_COUNT = 56;

/** Deterministic pseudo-random bar heights from a seed string (the track id). */
function barsFor(seed: string): number[] {
  let h = 2166136261;
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= seed.charCodeAt(i % Math.max(seed.length, 1)) + i * 31;
    h = Math.imul(h, 16777619);
    const v = ((h >>> 0) % 1000) / 1000;
    bars.push(0.25 + v * 0.75);
  }
  return bars;
}

interface Props {
  seed: string;
  position: number;
  duration: number;
  onSeek: (seconds: number) => void;
}

/**
 * Amber waveform seekbar. Bars are decorative-but-deterministic
 * (derived from the track id, stable per track); position is real —
 * filled bars track playback, and dragging scrubs.
 * ROLLBACK (2026-12-08, his order at 17:47): this component is the
 * 3.0 build's seekbar, restored verbatim from
 * scraftie-3.0-queue-drag-fix.zip (md5 1e4646fb61…) after the
 * round-3 continuous line crashed the app on touch. The interaction
 * code is the 3.0 code exactly: React-state scrub ratio, a
 * Gesture.Race(pan, tap) rebuilt on every render, per-move runOnJS
 * updates, seek fired from pan onEnd / tap onEnd. Exactly two
 * deviations from the 3.0 file, both forced by changes since:
 * (a) theme tokens via useTheme() (amberOnTint filled / trackOnTint
 * unfilled — the tokens the round-2 rewrite used for these same
 * bars) instead of the hard-coded Vinyl colors, because 3.0
 * predates the three-theme system; (b) it is mounted as fixed
 * chrome outside the ScrollView, where the line sat, instead of
 * inside the scroll as in 3.0.
 */
export function WaveformSeekbar({ seed, position, duration, onSeek }: Props) {
  const theme = useTheme();
  const bars = useMemo(() => barsFor(seed || 'track'), [seed]);
  const [width, setWidth] = useState(0);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);

  const ratio =
    scrubRatio ?? (duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0);

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      if (width > 0) runOnJS(setScrubRatio)(Math.max(0, Math.min(1, e.x / width)));
    })
    .onUpdate((e) => {
      if (width > 0) runOnJS(setScrubRatio)(Math.max(0, Math.min(1, e.x / width)));
    })
    .onEnd(() => {
      if (scrubRatio != null && duration > 0) runOnJS(onSeek)(scrubRatio * duration);
      runOnJS(setScrubRatio)(null);
    });

  const tap = Gesture.Tap().onEnd((e) => {
    if (width > 0 && duration > 0) {
      runOnJS(onSeek)(Math.max(0, Math.min(1, e.x / width)) * duration);
    }
  });

  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <View
        style={styles.wrap}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {bars.map((h, i) => {
          const filled = i / BAR_COUNT <= ratio;
          return (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  height: 6 + h * 22,
                  backgroundColor: filled ? theme.amberOnTint : theme.trackOnTint,
                },
              ]}
            />
          );
        })}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 36,
    width: '100%',
  },
  bar: { width: 3, borderRadius: 2 },
});
