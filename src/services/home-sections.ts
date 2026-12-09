import {
  getAlbum,
  getAlbumList,
  getArtists,
  getStarred,
  type Album,
  type Artist,
  type Session,
  type Song,
} from '@/lib/subsonic';
import { fetchAllAlbums } from '@/services/album-paging';
import { loadPlayCounts, loadRecentlyPlayed, type RecentEntry } from '@/services/recent';

/**
 * Home screen sections (Symfonium-style, per DeGarrius's spec
 * 2026-11-28): a vertical scroll of titled, horizontally swipeable
 * rows, each capped at 20 items on Home; tapping a title opens the
 * complete list on the /section/[key] route. This module is the one
 * place that knows each section's key, title, kind, and data source —
 * Home renders the top-20 shape, the section route the full shape.
 */

export type SectionKey =
  | 'continue-tracks'
  | 'recent-albums'
  | 'random-albums'
  | 'favorite-albums'
  | 'rediscover-albums'
  | 'favorite-tracks'
  | 'favorite-artists'
  | 'last-played-albums'
  | 'random-artists'
  | 'continue-albums'
  | 'most-played'
  | 'last-played-artists';

export type SectionKind = 'albums' | 'tracks' | 'artists';

export interface SectionData {
  key: SectionKey;
  title: string;
  kind: SectionKind;
  albums: Album[];
  songs: Song[];
  artists: Artist[];
}

export const SECTION_ORDER: SectionKey[] = [
  'continue-tracks',
  'recent-albums',
  'random-albums',
  'favorite-albums',
  'rediscover-albums',
  'favorite-tracks',
  'favorite-artists',
  'last-played-albums',
  'random-artists',
  'continue-albums',
  'most-played',
  'last-played-artists',
];

export const SECTION_TITLES: Record<SectionKey, string> = {
  'continue-tracks': 'Continue track listening',
  'recent-albums': 'Recently added albums',
  'random-albums': 'Random albums',
  'favorite-albums': 'Favorite albums',
  'rediscover-albums': 'Rediscover albums',
  'favorite-tracks': 'Favorite tracks',
  'favorite-artists': 'Favorite artists',
  'last-played-albums': 'Last played albums',
  'random-artists': 'Random artists',
  'continue-albums': 'Continue album listening',
  'most-played': 'Most played tracks',
  'last-played-artists': 'Last played artists',
};

export const SECTION_KINDS: Record<SectionKey, SectionKind> = {
  'continue-tracks': 'tracks',
  'recent-albums': 'albums',
  'random-albums': 'albums',
  'favorite-albums': 'albums',
  'rediscover-albums': 'albums',
  'favorite-tracks': 'tracks',
  'favorite-artists': 'artists',
  'last-played-albums': 'albums',
  'random-artists': 'artists',
  'continue-albums': 'albums',
  'most-played': 'tracks',
  'last-played-artists': 'artists',
};

export function isSectionKey(value: string | undefined): value is SectionKey {
  return value != null && value in SECTION_TITLES;
}

const HOME_CAP = 20;
/**
 * Random full lists stay a single fetch of this size: the server
 * re-randomizes per call, so offset-paging a random list would
 * duplicate some albums and skip others. Ordered full lists
 * (newest / recent) are paged to the end of the library instead —
 * see fetchAllAlbums; they used to stop silently at 120.
 */
const RANDOM_FULL_FETCH = 120;

function empty(key: SectionKey): SectionData {
  return {
    key,
    title: SECTION_TITLES[key],
    kind: SECTION_KINDS[key],
    albums: [],
    songs: [],
    artists: [],
  };
}

function isEmpty(data: SectionData): boolean {
  return data.albums.length === 0 && data.songs.length === 0 && data.artists.length === 0;
}

/** A section that errors is an empty section — Home just hides it. */
async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Distinct songs in play order (history is already de-duped; this is defensive). */
function historySongs(entries: RecentEntry[]): Song[] {
  const seen = new Set<string>();
  const songs: Song[] = [];
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const { playedAt: _playedAt, ...song } = entry;
    songs.push(song);
  }
  return songs;
}

/**
 * Albums from local play history, in play order. History entries only
 * carry an albumId when the track-meta map had one at record time
 * (entries recorded before that enrichment have none); when NO entry
 * carries one, fall back to the server's recent-albums list.
 */
async function continueAlbums(session: Session, entries: RecentEntry[], cap: number): Promise<Album[]> {
  const albumIds: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.albumId || seen.has(entry.albumId)) continue;
    seen.add(entry.albumId);
    albumIds.push(entry.albumId);
    if (albumIds.length >= cap) break;
  }
  if (albumIds.length === 0) {
    return safe(fetchAllAlbums(session, 'recent', cap), []);
  }
  const fetched = await Promise.all(
    albumIds.map((id) =>
      getAlbum(session, id)
        .then((r) => r.album)
        .catch(() => null),
    ),
  );
  return fetched.filter((a): a is Album => a != null);
}

/**
 * Artists from local play history, in play order. Entries carry the
 * artist NAME (no id), so match against the server artist index for
 * art/counts; unmatched names still render as monogram circles.
 */
async function lastPlayedArtists(
  session: Session,
  entries: RecentEntry[],
  cap: number,
): Promise<Artist[]> {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const name = entry.artist?.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length >= cap) break;
  }
  if (names.length === 0) return [];
  const index = await safe(getArtists(session), []);
  const byName = new Map(index.map((a) => [a.name.toLowerCase(), a]));
  return names.map((name) => byName.get(name.toLowerCase()) ?? { id: `name:${name}`, name });
}

/**
 * True when an artist entry carries a real server id that the
 * artist detail route can open. lastPlayedArtists mints
 * `name:<name>` ids for history names that match nothing in the
 * server index — those entries have no detail page (and no id must
 * ever be faked for them), so their taps keep the old behavior.
 */
export function artistHasServerId(artist: Artist): boolean {
  return !artist.id.startsWith('name:');
}

/** Load one section. `full` = complete list for the section route. */
export async function loadSection(
  session: Session,
  key: SectionKey,
  full: boolean,
): Promise<SectionData> {
  const data = empty(key);
  const cap = full ? Number.POSITIVE_INFINITY : HOME_CAP;
  const albumSize = full ? RANDOM_FULL_FETCH : HOME_CAP;

  switch (key) {
    case 'continue-tracks': {
      const entries = await safe(loadRecentlyPlayed(), []);
      data.songs = historySongs(entries).slice(0, cap);
      break;
    }
    case 'recent-albums':
      data.albums = full
        ? await safe(fetchAllAlbums(session, 'newest'), [])
        : await safe(getAlbumList(session, 'newest', HOME_CAP), []);
      break;
    case 'random-albums':
      data.albums = await safe(getAlbumList(session, 'random', albumSize), []);
      break;
    case 'rediscover-albums':
      // A fresh random fetch — Navidrome re-randomizes per call, so
      // this row differs from Random albums and reshuffles on refresh.
      data.albums = await safe(getAlbumList(session, 'random', albumSize), []);
      break;
    case 'last-played-albums':
      data.albums = full
        ? await safe(fetchAllAlbums(session, 'recent'), [])
        : await safe(getAlbumList(session, 'recent', HOME_CAP), []);
      break;
    case 'favorite-albums': {
      const starred = await safe(getStarred(session), null);
      data.albums = (starred?.albums ?? []).slice(0, cap);
      break;
    }
    case 'favorite-tracks': {
      const starred = await safe(getStarred(session), null);
      data.songs = (starred?.songs ?? []).slice(0, cap);
      break;
    }
    case 'favorite-artists': {
      const starred = await safe(getStarred(session), null);
      data.artists = (starred?.artists ?? []).slice(0, cap);
      break;
    }
    case 'random-artists': {
      const artists = await safe(getArtists(session), []);
      data.artists = shuffled(artists).slice(0, cap);
      break;
    }
    case 'continue-albums': {
      const entries = await safe(loadRecentlyPlayed(), []);
      data.albums = await continueAlbums(session, entries, full ? HOME_CAP * 6 : HOME_CAP);
      break;
    }
    case 'most-played': {
      const counts = await safe(loadPlayCounts(), []);
      data.songs = counts.map((c) => c.song).slice(0, cap);
      break;
    }
    case 'last-played-artists': {
      const entries = await safe(loadRecentlyPlayed(), []);
      data.artists = await lastPlayedArtists(session, entries, full ? HOME_CAP * 6 : HOME_CAP);
      break;
    }
  }
  return data;
}

/** All Home sections (top-20 shape), in display order, empties dropped. */
export async function loadHomeSections(session: Session): Promise<SectionData[]> {
  const sections = await Promise.all(
    SECTION_ORDER.map((key) => loadSection(session, key, false).catch(() => empty(key))),
  );
  return sections.filter((s) => !isEmpty(s));
}
