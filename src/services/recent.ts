import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Song } from '@/lib/subsonic';

/**
 * Locally recorded play history. Subsonic has no per-song "recently
 * played" endpoint for the client to read back, so the app records
 * what it actually played (on every active-track change) and the
 * Recently Played screen renders exactly that — real local data,
 * newest first, de-duplicated by song.
 */

const KEY = 'scraftie.recently-played.v1';
const MAX_ENTRIES = 100;

export interface RecentEntry extends Song {
  playedAt: number;
}

export async function recordPlayed(song: Song): Promise<void> {
  try {
    const existing = await loadRecentlyPlayed();
    const next = [
      { ...song, playedAt: Date.now() },
      ...existing.filter((e) => e.id !== song.id),
    ].slice(0, MAX_ENTRIES);
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  await incrementPlayCount(song);
}

export async function loadRecentlyPlayed(): Promise<RecentEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Play counts (for Home's "Most played tracks")
//
// The history list above is de-duplicated by song, so it cannot answer
// "how many times did I play this". A sibling store keeps a per-song
// counter, incremented by recordPlayed on every play. The first time
// the store is read it seeds itself ONCE from the existing history:
// history entries are unique songs, so each seeds at count 1 ranked by
// its playedAt — real repeat counts accumulate from then on.
// ---------------------------------------------------------------------------

const COUNTS_KEY = 'scraftie.play-counts.v1';

export interface PlayCountEntry {
  song: Song;
  count: number;
  lastPlayedAt: number;
}

type PlayCountsMap = Record<string, PlayCountEntry>;

async function loadPlayCountsMap(): Promise<PlayCountsMap> {
  try {
    const raw = await AsyncStorage.getItem(COUNTS_KEY);
    if (raw != null) {
      const parsed = JSON.parse(raw) as PlayCountsMap;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  // First read ever: seed once from play history (unique songs, so
  // count 1 each, recency carried by playedAt), then persist so the
  // seed never runs again.
  const seeded: PlayCountsMap = {};
  for (const entry of await loadRecentlyPlayed()) {
    const { playedAt, ...song } = entry;
    seeded[entry.id] = { song, count: 1, lastPlayedAt: playedAt };
  }
  try {
    await AsyncStorage.setItem(COUNTS_KEY, JSON.stringify(seeded));
  } catch {}
  return seeded;
}

async function incrementPlayCount(song: Song): Promise<void> {
  try {
    const map = await loadPlayCountsMap();
    const prev = map[song.id];
    map[song.id] = {
      song,
      count: (prev?.count ?? 0) + 1,
      lastPlayedAt: Date.now(),
    };
    await AsyncStorage.setItem(COUNTS_KEY, JSON.stringify(map));
  } catch {}
}

/** All counted songs, most played first; ties break to most recent. */
export async function loadPlayCounts(): Promise<PlayCountEntry[]> {
  const map = await loadPlayCountsMap();
  return Object.values(map).sort(
    (a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt,
  );
}
