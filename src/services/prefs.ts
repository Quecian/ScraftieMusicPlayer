import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ThemeId } from '@/constants/theme';
import type { AlbumSortMode } from '@/services/album-paging';

/**
 * Album artwork size (his ruling, 2026-12-07): 'large' is the app
 * default — bigger cards for bigger fingers. 'compact' restores the
 * original pre-2026-12-07 sizes for anyone who prefers the denser
 * layout. Read by AlbumCard and every list/grid that sizes one.
 */
export type AlbumSize = 'large' | 'compact';

/**
 * Small AsyncStorage-backed preferences. These back the Settings
 * screen (app functionality) and Profile screen (personalization).
 * Every pref here is actually read by the code path it describes —
 * no decorative toggles.
 */

export interface Prefs {
  /** Drawer/profile display name. Empty = use the server username. */
  displayName: string;
  /** Playback resolves the local file before streaming when both exist. */
  preferDownloads: boolean;
  /** Refuse downloads unless the connection is Wi-Fi/Ethernet. */
  wifiOnlyDownloads: boolean;
  /** Albums screen sort. Default A–Z (his ruling, 2026-12-07). */
  albumsSort: AlbumSortMode;
  /** Album card size everywhere AlbumCard renders. Default large. */
  albumSize: AlbumSize;
  /**
   * Active theme (theme system, 2026-12-08): 'midnight-vinyl'
   * (default, the original look), 'aurora-glass', or 'light'
   * (Daylight Vinyl). Read live via useTheme(); switching applies
   * app-wide with no restart.
   */
  theme: ThemeId;
}

const KEY = 'scraftie.prefs.v1';

const DEFAULTS: Prefs = {
  displayName: '',
  preferDownloads: true,
  wifiOnlyDownloads: false,
  albumsSort: 'name-asc',
  albumSize: 'large',
  theme: 'midnight-vinyl',
};

let cache: Prefs | null = null;

export async function loadPrefs(): Promise<Prefs> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) } : { ...DEFAULTS };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

export async function getPref<K extends keyof Prefs>(key: K): Promise<Prefs[K]> {
  const prefs = await loadPrefs();
  return prefs[key];
}

export async function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void> {
  const prefs = await loadPrefs();
  prefs[key] = value;
  cache = prefs;
  notifyPrefsChanged();
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {}
}

/**
 * Live prefs: setPref notifies subscribers so a change made on the
 * Settings screen re-renders every mounted consumer immediately —
 * no restart, no remount. (The plain loadPrefs() reads elsewhere
 * are one-shot snapshots and do NOT live-update; use usePrefs()
 * for anything the user can change while other screens exist.)
 */
const listeners = new Set<() => void>();

export function subscribePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyPrefsChanged() {
  listeners.forEach((listener) => listener());
}

/** Reactive prefs snapshot: loads once, then tracks every setPref. */
export function usePrefs(): Prefs {
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULTS);

  useEffect(() => {
    let live = true;
    const sync = () => {
      void loadPrefs().then((p) => {
        if (live) setPrefsState({ ...p });
      });
    };
    sync();
    const unsubscribe = subscribePrefs(sync);
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  return prefs;
}
