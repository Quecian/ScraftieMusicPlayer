import * as SecureStore from 'expo-secure-store';

import { NAVIDROME_SESSION_INACTIVITY_MS } from '@/config/navidrome-server';
import { proxyBaseUrl } from '@/services/tailnet-state';
import { md5 } from './md5';

/**
 * Minimal Subsonic API client for Navidrome.
 *
 * Auth: token auth — token = md5(password + salt). The plain password is
 * never stored and never sent. We store server URL, username, salt and
 * token in Expo SecureStore (encrypted, device keystore backed).
 * A fresh salt/token pair is generated at login; the stored token can be
 * reused for later sessions exactly like a password equivalent, so treat
 * the phone as the credential — logout wipes it.
 */

export interface Session {
  server: string; // e.g. http://100.x.x.x:4533  (no trailing slash)
  username: string;
  salt: string;
  token: string;
  /** Epoch ms of last successful use. Session dies 7 days after this. */
  lastActiveAt?: number;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  artistId?: string;
  coverArt?: string;
  songCount?: number;
  year?: number;
  duration?: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string;
  coverArt?: string;
  duration?: number; // seconds
  track?: number;
  discNumber?: number;
  /** Stream facts Navidrome reports per file — may be absent. */
  bitRate?: number; // kb/s
  suffix?: string; // file format, e.g. "mp3", "flac"
  size?: number; // bytes
  contentType?: string;
  /** Present only when the server tags the track explicit. */
  explicit?: boolean;
  /**
   * Server-side play stats (OpenSubsonic fields Navidrome maintains:
   * play count and last-played timestamp). Present on song payloads
   * from Navidrome; absent from servers that don't track them.
   */
  playCount?: number;
  played?: string;
}

export interface Playlist {
  id: string;
  name: string;
  comment?: string;
  songCount?: number;
  duration?: number; // seconds
  coverArt?: string;
  owner?: string;
}

export interface RadioStation {
  id: string;
  name: string;
  streamUrl: string;
  homePageUrl?: string;
}

export interface Artist {
  id: string;
  name: string;
  albumCount?: number;
  songCount?: number;
  coverArt?: string;
}

const STORE_KEY = 'scraftie.session.v1';
const CLIENT = 'ScraftieMusic';
const API_VERSION = '1.16.1';

function randomSalt(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

export function normalizeServer(raw: string): string {
  let s = raw.trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/\/+$/, '');
}

export async function saveSession(session: Session): Promise<void> {
  session.lastActiveAt = Date.now();
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(session));
}

/** Mark the session as used now (slides the 7-day inactivity window). */
export async function touchSession(session: Session): Promise<void> {
  session.lastActiveAt = Date.now();
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(session));
}

export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(STORE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.server || !parsed.username || !parsed.token || !parsed.salt) return null;
    if (
      typeof parsed.lastActiveAt === 'number' &&
      Date.now() - parsed.lastActiveAt > NAVIDROME_SESSION_INACTIVITY_MS
    ) {
      // One week of inactivity: session expired, token wiped.
      await SecureStore.deleteItemAsync(STORE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(STORE_KEY);
}

/** Create a session from a plain password (used once, at login). */
export function createSession(server: string, username: string, password: string): Session {
  const salt = randomSalt();
  return {
    server: normalizeServer(server),
    username: username.trim(),
    salt,
    token: md5(password + salt),
  };
}

function authParams(session: Session): Record<string, string> {
  return {
    u: session.username,
    t: session.token,
    s: session.salt,
    v: API_VERSION,
    c: CLIENT,
    f: 'json',
  };
}

function buildUrl(session: Session, endpoint: string, params: Record<string, string> = {}): string {
  const all = { ...authParams(session), ...params };
  const qs = Object.entries(all)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  const base = proxyBaseUrl() ?? session.server;
  return `${base}/rest/${endpoint}?${qs}`;
}

interface SubsonicResponse {
  'subsonic-response': {
    status: string;
    error?: { code: number; message: string };
    [key: string]: unknown;
  };
}

async function request<T>(
  session: Session,
  endpoint: string,
  params: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(buildUrl(session, endpoint, params));
  if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
  void touchSession(session);
  const json = (await res.json()) as SubsonicResponse;
  const body = json['subsonic-response'];
  if (!body) throw new Error('Unexpected response from server');
  if (body.status !== 'ok') {
    throw new Error(body.error?.message ?? 'Server rejected the request');
  }
  return body as T;
}

/** Subsonic sometimes returns a single object where an array is expected. */
export function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export async function ping(session: Session): Promise<void> {
  await request(session, 'ping');
}

export async function getAlbumList(
  session: Session,
  type: 'newest' | 'alphabeticalByName' | 'random' | 'recent' = 'newest',
  size = 50,
  offset = 0,
): Promise<Album[]> {
  const body = await request<{ albumList2?: { album?: Album | Album[] } }>(session, 'getAlbumList2', {
    type,
    size: String(size),
    offset: String(offset),
  });
  return asArray(body.albumList2?.album);
}

export async function getAlbum(
  session: Session,
  id: string,
): Promise<{ album: Album; songs: Song[] }> {
  const body = await request<{ album?: Album & { song?: Song | Song[] } }>(session, 'getAlbum', {
    id,
  });
  if (!body.album) throw new Error('Album not found');
  const { song, ...album } = body.album;
  return { album: album as Album, songs: asArray(song) };
}

export async function getArtists(session: Session): Promise<Artist[]> {
  const body = await request<{
    artists?: { index?: { artist?: Artist | Artist[] } | { artist?: Artist | Artist[] }[] };
  }>(session, 'getArtists');
  const indexes = asArray(body.artists?.index);
  const artists: Artist[] = [];
  for (const idx of indexes) artists.push(...asArray(idx.artist));
  return artists;
}

export async function getArtistAlbums(session: Session, id: string): Promise<Album[]> {
  const body = await request<{ artist?: { album?: Album | Album[] } }>(session, 'getArtist', { id });
  return asArray(body.artist?.album);
}

export interface ArtistDetail {
  artist: Artist;
  albums: Album[];
}

/** One artist with their albums (Subsonic getArtist, full payload). */
export async function getArtist(session: Session, id: string): Promise<ArtistDetail> {
  const body = await request<{ artist?: Artist & { album?: Album | Album[] } }>(
    session,
    'getArtist',
    { id },
  );
  if (!body.artist) throw new Error('Artist not found');
  const { album, ...artist } = body.artist;
  return { artist: artist as Artist, albums: asArray(album) };
}

/**
 * The server's top songs for an artist (Subsonic getTopSongs —
 * Navidrome backs it with its chart data). Keyed by artist NAME,
 * as the endpoint requires. May legitimately return an empty list
 * for artists the chart source doesn't know.
 */
export async function getTopSongs(
  session: Session,
  artistName: string,
  count = 5,
): Promise<Song[]> {
  const body = await request<{ topSongs?: { song?: Song | Song[] } }>(session, 'getTopSongs', {
    artist: artistName,
    count: String(count),
  });
  return asArray(body.topSongs?.song);
}

/**
 * Dedicated artist image URL from getArtistInfo2, when the server
 * has one (Navidrome serves its cached artist image this way).
 * Returns undefined on any failure or absence — callers fall back
 * to the artist's coverArt, then to a monogram.
 */
export async function getArtistInfoImageUrl(
  session: Session,
  id: string,
): Promise<string | undefined> {
  try {
    const body = await request<{
      artistInfo2?: { artistImageUrl?: string; largeImageUrl?: string; mediumImageUrl?: string };
    }>(session, 'getArtistInfo2', { id });
    const info = body.artistInfo2;
    return info?.largeImageUrl ?? info?.artistImageUrl ?? info?.mediumImageUrl ?? undefined;
  } catch {
    return undefined;
  }
}

export interface SearchResults {
  albums: Album[];
  songs: Song[];
  artists: Artist[];
}

export async function search(session: Session, query: string): Promise<SearchResults> {
  const body = await request<{
    searchResult3?: {
      album?: Album | Album[];
      song?: Song | Song[];
      artist?: Artist | Artist[];
    };
  }>(session, 'search3', { query, albumCount: '20', songCount: '30', artistCount: '10' });
  return {
    albums: asArray(body.searchResult3?.album),
    songs: asArray(body.searchResult3?.song),
    artists: asArray(body.searchResult3?.artist),
  };
}

export function streamUrl(session: Session, songId: string): string {
  return buildUrl(session, 'stream', { id: songId });
}

/**
 * Original-file download URL (Subsonic `download` endpoint — no
 * transcoding), used by offline listening. Auth rides along as query
 * params exactly like streamUrl, so it inherits the tailnet proxy
 * routing from buildUrl.
 */
export function downloadUrl(session: Session, songId: string): string {
  return buildUrl(session, 'download', { id: songId });
}

export async function getPlaylists(session: Session): Promise<Playlist[]> {
  const body = await request<{ playlists?: { playlist?: Playlist | Playlist[] } }>(
    session,
    'getPlaylists',
  );
  return asArray(body.playlists?.playlist);
}

export async function getPlaylist(
  session: Session,
  id: string,
): Promise<{ playlist: Playlist; songs: Song[] }> {
  const body = await request<{ playlist?: Playlist & { entry?: Song | Song[] } }>(
    session,
    'getPlaylist',
    { id },
  );
  if (!body.playlist) throw new Error('Playlist not found');
  const { entry, ...playlist } = body.playlist;
  return { playlist: playlist as Playlist, songs: asArray(entry) };
}

export async function getRadioStations(session: Session): Promise<RadioStation[]> {
  const body = await request<{
    internetRadioStations?: { internetRadioStation?: RadioStation | RadioStation[] };
  }>(session, 'getInternetRadioStations');
  return asArray(body.internetRadioStations?.internetRadioStation);
}

/** Songs the user has starred (favorited) on the server. */
export async function getStarredSongs(session: Session): Promise<Song[]> {
  const body = await request<{ starred2?: { song?: Song | Song[] } }>(session, 'getStarred2');
  return asArray(body.starred2?.song);
}

export interface Starred {
  albums: Album[];
  songs: Song[];
  artists: Artist[];
}

/** Everything the user has starred on the server (getStarred2). */
export async function getStarred(session: Session): Promise<Starred> {
  const body = await request<{
    starred2?: {
      album?: Album | Album[];
      song?: Song | Song[];
      artist?: Artist | Artist[];
    };
  }>(session, 'getStarred2');
  return {
    albums: asArray(body.starred2?.album),
    songs: asArray(body.starred2?.song),
    artists: asArray(body.starred2?.artist),
  };
}

export async function starSong(session: Session, songId: string): Promise<void> {
  await request(session, 'star', { id: songId });
}

export async function unstarSong(session: Session, songId: string): Promise<void> {
  await request(session, 'unstar', { id: songId });
}

/**
 * Lyrics for a song, when the server has them (embedded tags).
 * Returns null when the server has no lyrics for the track — the
 * player shows an honest empty state in that case.
 */
export async function getLyrics(
  session: Session,
  artist: string,
  title: string,
): Promise<string | null> {
  try {
    const body = await request<{ lyrics?: { value?: string; _: string } | { value?: string } }>(
      session,
      'getLyrics',
      { artist, title },
    );
    const raw = (body.lyrics as { _?: string; value?: string } | undefined)?._ ??
      (body.lyrics as { value?: string } | undefined)?.value;
    const text = typeof raw === 'string' ? raw.trim() : '';
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

export function coverArtUrl(session: Session, coverArtId: string | undefined, size = 300): string | undefined {
  if (!coverArtId) return undefined;
  return buildUrl(session, 'getCoverArt', { id: coverArtId, size: String(size) });
}

export function formatDuration(totalSeconds: number | undefined): string {
  // Publication pass (2026-12-08): 0 is a real position, not
  // a missing value - it renders "0:00". The old guard
  // conflated the two (`!totalSeconds` is true for 0), so
  // the player's elapsed-time label sat BLANK for the first
  // beat of every track, until the first progress poll
  // landed a nonzero position - one of the stale-looking
  // labels in his track-change recordings. Only a genuinely
  // absent or invalid duration renders empty.
  if (totalSeconds == null || totalSeconds < 0 || Number.isNaN(totalSeconds)) return '';
  const s = Math.floor(totalSeconds);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const mm = h > 0 ? String(m % 60).padStart(2, '0') : String(m);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
