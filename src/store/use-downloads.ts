import { create } from 'zustand';

import type { Session, Song } from '@/lib/subsonic';
import {
  clearAllDownloads,
  downloadSong,
  downloadSongs,
  loadRegistry,
  removeDownload,
  subscribeDownloads,
  type DownloadEntry,
} from '@/services/downloads';

interface DownloadsState {
  entries: Record<string, DownloadEntry>;
  /** songId -> 0..1 while a download is in flight. */
  progress: Record<string, number>;
  /** Label of a bulk (album/playlist) download in flight, or null. */
  bulkLabel: string | null;
  bulkProgress: number;
  lastError: string | null;
  refresh: () => Promise<void>;
  download: (session: Session, song: Song) => Promise<void>;
  downloadMany: (session: Session, songs: Song[], label: string) => Promise<void>;
  remove: (trackId: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

export const useDownloads = create<DownloadsState>((set, get) => ({
  entries: {},
  progress: {},
  bulkLabel: null,
  bulkProgress: 0,
  lastError: null,

  refresh: async () => {
    const entries = await loadRegistry();
    set({ entries: { ...entries } });
  },

  download: async (session, song) => {
    if (get().entries[song.id] || get().progress[song.id] != null) return;
    set((s) => ({ progress: { ...s.progress, [song.id]: 0 }, lastError: null }));
    try {
      await downloadSong(session, song, (f) =>
        set((s) => ({ progress: { ...s.progress, [song.id]: f } })),
      );
    } catch (e) {
      set({ lastError: e instanceof Error ? e.message : 'Download failed.' });
    } finally {
      set((s) => {
        const progress = { ...s.progress };
        delete progress[song.id];
        return { progress };
      });
      await get().refresh();
    }
  },

  downloadMany: async (session, songs, label) => {
    if (get().bulkLabel) return;
    set({ bulkLabel: label, bulkProgress: 0, lastError: null });
    try {
      const { failed } = await downloadSongs(session, songs, (f) => set({ bulkProgress: f }));
      if (failed > 0) {
        set({ lastError: `${failed} track${failed === 1 ? '' : 's'} could not be downloaded.` });
      }
    } catch (e) {
      set({ lastError: e instanceof Error ? e.message : 'Download failed.' });
    } finally {
      set({ bulkLabel: null, bulkProgress: 0 });
      await get().refresh();
    }
  },

  remove: async (trackId) => {
    await removeDownload(trackId);
    await get().refresh();
  },

  clearAll: async () => {
    await clearAllDownloads();
    await get().refresh();
  },
}));

// Keep the store in sync if the registry changes elsewhere.
subscribeDownloads(() => {
  void useDownloads.getState().refresh();
});
