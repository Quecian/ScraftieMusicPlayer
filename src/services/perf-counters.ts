/**
 * Perf counters (round-2 fix pass, 2026-12-08 - Item Zero
 * instrumentation). The seek-freeze investigation needed counts,
 * not impressions: how many queue refreshes start vs publish vs
 * get discarded as stale, how many artwork color samples a track
 * change costs, how many seeks are issued. These counters are
 * __DEV__-only and cost nothing in release builds; they log a
 * one-line summary from the player refresh path so a dev session
 * can watch the numbers while skipping/seeking.
 *
 * What they proved on paper before the fix (code audit against
 * the installed library sources, recorded in
 * IMPLEMENTATION_NOTES): the old seekbar fired one JS setState
 * per gesture move event (an unbounded runOnJS backlog), the
 * player/queue/sheet each fetched the full 500-track queue per
 * track change, and RNTP's useProgress could publish a stale
 * position across a track change or a seek. The counters stay in
 * as the regression tripwire for the same paths.
 */
export const perfCounters = {
  /** Player queue refreshes started. */
  refreshStarted: 0,
  /** Refreshes that actually published new window state. */
  refreshPublished: 0,
  /** Refreshes that published nothing (window unchanged). */
  refreshSkippedSame: 0,
  /** Refreshes discarded because a newer one superseded them. */
  refreshDiscarded: 0,
  /** Queue-sheet refreshes that replaced the track array. */
  queueRefreshPublished: 0,
  /** Queue-sheet refreshes that reused the existing array
   *  (order unchanged - only the active index moved). */
  queueRefreshSkipped: 0,
  /** getColors sampling calls issued by the player. */
  colorSamples: 0,
  /** Seeks issued from the player's seekbar. */
  seeksIssued: 0,
  /** Seeks whose target the engine verifiably reached
   *  (round-3: seeks are verified against getProgress polls
   *  after seekTo, not fire-and-forget). */
  seeksVerified: 0,
  /** Seeks that never landed within the verify window
   *  (round-3) - each one is also written to the playback
   *  journal, so a device session can show the count. */
  seeksFailed: 0,
  /** Progress polls abandoned by the per-poll timeout
   *  (round-3): a getProgress call that never settled. Before
   *  the timeout existed, one such call stalled the poll
   *  loop - and the position display - indefinitely. */
  progressPollTimeouts: 0,
};

export type PerfCounterKey = keyof typeof perfCounters;

export function perfCount(key: PerfCounterKey): void {
  if (__DEV__) perfCounters[key] += 1;
}

export function perfLog(tag: string): void {
  if (__DEV__) {
    console.info(`[perf] ${tag}`, { ...perfCounters });
  }
}
