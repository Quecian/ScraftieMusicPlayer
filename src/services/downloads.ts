import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';

import { downloadUrl, streamUrl, type Session, type Song } from '@/lib/subsonic';
import { getPref } from '@/services/prefs';

/**
 * Offline listening — download registry.
 *
 * Downloaded files live under <documentDirectory>/scraftie-downloads/
 * as `<songId>.<suffix>`. The registry (trackId -> entry) is kept in
 * AsyncStorage and mirrored in memory so playback can resolve a local
 * URI synchronously-ish without hitting storage on every track.
 * Registry entries carry everything the UI needs to render the track
 * offline (title/artist/album/cover/duration), because off-tailnet
 * the server can't be asked.
 */

export interface DownloadEntry {
  trackId: string;
  localUri: string;
  size: number; // bytes on disk
  downloadedAt: number; // epoch ms
  title: string;
  artist: string;
  album: string;
  albumId?: string;
  coverArt?: string;
  duration?: number;
  suffix?: string;
}

const REGISTRY_KEY = 'scraftie.downloads.v1';
export const DOWNLOADS_DIR = `${FileSystem.documentDirectory ?? ''}scraftie-downloads/`;

let cache: Record<string, DownloadEntry> | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeDownloads(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export async function loadRegistry(): Promise<Record<string, DownloadEntry>> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(REGISTRY_KEY);
    cache = raw ? (JSON.parse(raw) as Record<string, DownloadEntry>) : {};
  } catch {
    cache = {};
  }
  return cache;
}

export function cachedRegistry(): Record<string, DownloadEntry> {
  return cache ?? {};
}

/** Local file URI for a track if a download exists, else null. */
export async function getDownloadedUri(trackId: string): Promise<string | null> {
  const registry = await loadRegistry();
  const entry = registry[trackId];
  if (!entry) return null;
  const info = await FileSystem.getInfoAsync(entry.localUri);
  return info.exists ? entry.localUri : null;
}

export function getDownloadedUriSync(trackId: string): string | null {
  return cache?.[trackId]?.localUri ?? null;
}

async function persist(): Promise<void> {
  try {
    await AsyncStorage.setItem(REGISTRY_KEY, JSON.stringify(cache ?? {}));
  } catch {
    // Registry write failed — the in-memory copy still serves this session.
  }
  notify();
}

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DOWNLOADS_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOADS_DIR, { intermediates: true });
  }
}

function fileNameFor(song: Song): string {
  const suffix = (song.suffix ?? 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
  return `${song.id}.${suffix.toLowerCase()}`;
}

export type DownloadProgress = (fraction: number) => void;

/**
 * Download one song's original file from the server. Throws on
 * failure; partial files are cleaned up by the caller-visible state
 * (no registry entry is written until the file is complete).
 */
export async function downloadSong(
  session: Session,
  song: Song,
  onProgress?: DownloadProgress,
): Promise<DownloadEntry> {
  const registry = await loadRegistry();
  if (registry[song.id]) return registry[song.id];

  if ((await getPref('wifiOnlyDownloads')) === true) {
    const net = await NetInfo.fetch();
    if (net.type !== 'wifi' && net.type !== 'ethernet') {
      throw new Error('Wi-Fi only downloads are on, and this connection is not Wi-Fi.');
    }
  }

  await ensureDir();
  const localUri = DOWNLOADS_DIR + fileNameFor(song);
  const url = downloadUrl(session, song.id);

  const resumable = FileSystem.createDownloadResumable(
    url,
    localUri,
    {},
    (p) => {
      if (p.totalBytesExpectedToWrite > 0) {
        onProgress?.(p.totalBytesWritten / p.totalBytesExpectedToWrite);
      }
    },
  );

  let result = await resumable.downloadAsync();
  if (!result || result.status < 200 || result.status >= 300) {
    // Some servers answer `download` with a redirect/attachment quirk;
    // fall back to the plain stream endpoint, same auth pattern.
    try {
      await FileSystem.deleteAsync(localUri, { idempotent: true });
    } catch {}
    result = await FileSystem.downloadAsync(streamUrl(session, song.id), localUri);
    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error(`Download failed (HTTP ${result?.status ?? 'no response'})`);
    }
  }

  const info = await FileSystem.getInfoAsync(result.uri);
  const entry: DownloadEntry = {
    trackId: song.id,
    localUri: result.uri,
    size:
      info.exists && 'size' in info && typeof (info as { size?: unknown }).size === 'number'
        ? ((info as { size: number }).size as number)
        : (song.size ?? 0),
    downloadedAt: Date.now(),
    title: song.title,
    artist: song.artist,
    album: song.album,
    albumId: song.albumId,
    coverArt: song.coverArt,
    duration: song.duration,
    suffix: song.suffix,
  };
  const reg = await loadRegistry();
  reg[song.id] = entry;
  cache = reg;
  await persist();
  return entry;
}

/** Download many songs sequentially (album / playlist), reporting overall progress. */
export async function downloadSongs(
  session: Session,
  songs: Song[],
  onProgress?: DownloadProgress,
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (let i = 0; i < songs.length; i++) {
    try {
      await downloadSong(session, songs[i], (f) => {
        onProgress?.((i + f) / songs.length);
      });
      done++;
    } catch {
      failed++;
    }
    onProgress?.((i + 1) / songs.length);
  }
  return { done, failed };
}

export async function removeDownload(trackId: string): Promise<void> {
  const registry = await loadRegistry();
  const entry = registry[trackId];
  if (!entry) return;
  try {
    await FileSystem.deleteAsync(entry.localUri, { idempotent: true });
  } catch {}
  delete registry[trackId];
  cache = registry;
  await persist();
}

export async function clearAllDownloads(): Promise<void> {
  try {
    await FileSystem.deleteAsync(DOWNLOADS_DIR, { idempotent: true });
  } catch {}
  cache = {};
  await persist();
}

export function totalDownloadSize(entries: Record<string, DownloadEntry>): number {
  return Object.values(entries).reduce((sum, e) => sum + (e.size ?? 0), 0);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Convert a registry entry back into a Song-shaped object for playback/UI. */
export function entryToSong(entry: DownloadEntry): Song {
  return {
    id: entry.trackId,
    title: entry.title,
    artist: entry.artist,
    album: entry.album,
    albumId: entry.albumId,
    coverArt: entry.coverArt,
    duration: entry.duration,
    suffix: entry.suffix,
    size: entry.size,
  };
}
