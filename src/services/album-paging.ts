import { getAlbumList, type Album, type Session } from '@/lib/subsonic';

/**
 * Paged album fetching. Subsonic album lists page via size+offset;
 * a single fixed-size fetch silently caps the list at that size
 * (the old Albums/section grids stopped at 120, Recently Added at
 * 60, in libraries much larger than that). Ordered list types
 * (newest / recent / alphabeticalByName) page deterministically, so
 * they can be walked to the true end of the library. Random must
 * NOT be paged: the server re-randomizes per call, so page 2 would
 * duplicate some albums and skip others — random lists stay a
 * single fetch and reshuffle on refresh instead.
 */

export const ALBUM_PAGE_SIZE = 120;

/** Runaway-server guard: 200 pages × 120 = 24,000 albums. */
const MAX_PAGES = 200;

export type OrderedAlbumListType = 'newest' | 'recent' | 'alphabeticalByName';

/**
 * Sort modes for the Albums screen. `name-asc` (A–Z) is the default
 * (his ruling, 2026-12-07: the Albums screen opens alphabetical).
 * Native-order modes (name-asc, newest) page incrementally in the
 * UI; the flipped modes (name-desc, oldest) have no server-side
 * order, so they load the complete native list and reverse it —
 * exact over the whole library, per the album-cap fix rules.
 * Random is a single reshuffled fetch (never paged — see header).
 */
export type AlbumSortMode = 'name-asc' | 'name-desc' | 'newest' | 'oldest' | 'random';

/** The server list type a mode reads, in the server's native order. */
export function nativeListType(mode: AlbumSortMode): OrderedAlbumListType | 'random' {
  switch (mode) {
    case 'name-asc':
    case 'name-desc':
      return 'alphabeticalByName';
    case 'newest':
    case 'oldest':
      return 'newest';
    case 'random':
      return 'random';
  }
}

/** True for modes whose display order IS the server order (pageable). */
export function isNativeOrderSort(mode: AlbumSortMode): mode is 'name-asc' | 'newest' {
  return mode === 'name-asc' || mode === 'newest';
}

/**
 * The complete list for the non-pageable modes, in display order:
 * flipped modes fetch the whole native list and reverse it; random
 * returns one fresh batch (refresh reshuffles).
 */
export async function fetchAlbumsSorted(
  session: Session,
  mode: Exclude<AlbumSortMode, 'name-asc' | 'newest'>,
): Promise<Album[]> {
  if (mode === 'random') {
    return getAlbumList(session, 'random', ALBUM_PAGE_SIZE, 0);
  }
  const all = await fetchAllAlbums(session, nativeListType(mode) as OrderedAlbumListType);
  return all.reverse();
}

/** Append a page of albums, dropping ids already present (order preserved). */
export function appendAlbums(existing: Album[], page: Album[]): Album[] {
  const seen = new Set(existing.map((a) => a.id));
  const fresh = page.filter((a) => !seen.has(a.id));
  return fresh.length === 0 ? existing : [...existing, ...fresh];
}

/**
 * Page through an ordered album list until the server returns a
 * short/empty page — the complete list, no silent cap. `limit`
 * stops paging early once at least that many albums are collected
 * (the final page may overshoot; the result is sliced to `limit`).
 */
export async function fetchAllAlbums(
  session: Session,
  type: OrderedAlbumListType,
  limit: number = Number.POSITIVE_INFINITY,
): Promise<Album[]> {
  let albums: Album[] = [];
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await getAlbumList(session, type, ALBUM_PAGE_SIZE, offset);
    if (batch.length === 0) break;
    albums = appendAlbums(albums, batch);
    offset += batch.length;
    if (albums.length >= limit || batch.length < ALBUM_PAGE_SIZE) break;
  }
  return albums.slice(0, limit);
}
