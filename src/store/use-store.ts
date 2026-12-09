import { create } from 'zustand';

import type { Session } from '@/lib/subsonic';

interface AppState {
  session: Session | null;
  /** True until the stored session has been loaded from SecureStore. */
  restoring: boolean;
  setSession: (session: Session | null) => void;
  setRestoring: (restoring: boolean) => void;

  /** Hamburger drawer visibility (rendered once in the root layout). */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;

  /** Human label for where the current queue came from, e.g. an album name. */
  queueSource: string;
  setQueueSource: (label: string) => void;

  /** Song ids starred on the server (kept in sync via getStarred2/star/unstar). */
  favoriteIds: string[];
  setFavoriteIds: (ids: string[]) => void;

  /** Epoch ms when the sleep timer fires, or null when no timer is set. */
  sleepTimerEndsAt: number | null;
  setSleepTimerEndsAt: (endsAt: number | null) => void;

  /**
   * Player presentation state (Symfonium-style sheets, not routes):
   * 'mini' = only the mini bar, 'player' = Now Playing sheet open,
   * 'queue' = Up Next sheet open on top of whatever is beneath it.
   * The drag positions themselves live in Reanimated shared values
   * inside components/player-sheet.tsx; this store only holds the
   * REST state that gestures and buttons commit to.
   */
  sheet: SheetState;
  /** Where closing the queue lands: the player, or back to mini. */
  queueReturn: 'mini' | 'player';
  setSheet: (sheet: SheetState) => void;
  openPlayer: () => void;
  openQueue: () => void;
  closeQueue: () => void;
  collapseToMini: () => void;
}

export type SheetState = 'mini' | 'player' | 'queue';

export const useStore = create<AppState>((set) => ({
  session: null,
  restoring: true,
  setSession: (session) => set({ session }),
  setRestoring: (restoring) => set({ restoring }),

  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),

  queueSource: 'Your library',
  setQueueSource: (queueSource) => set({ queueSource }),

  favoriteIds: [],
  setFavoriteIds: (favoriteIds) => set({ favoriteIds }),

  sleepTimerEndsAt: null,
  setSleepTimerEndsAt: (sleepTimerEndsAt) => set({ sleepTimerEndsAt }),

  sheet: 'mini',
  queueReturn: 'mini',
  setSheet: (sheet) => set({ sheet }),
  openPlayer: () => set({ sheet: 'player' }),
  openQueue: () =>
    set((s) => ({
      sheet: 'queue',
      // Opening the queue from the player returns to the player;
      // from anywhere else (mini bar, deep link) it returns to mini.
      queueReturn: s.sheet === 'player' ? 'player' : s.sheet === 'queue' ? s.queueReturn : 'mini',
    })),
  closeQueue: () => set((s) => ({ sheet: s.queueReturn })),
  collapseToMini: () => set({ sheet: 'mini' }),
}));
