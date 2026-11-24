import { create } from 'zustand';

import type { Session } from '@/lib/subsonic';

interface AppState {
  session: Session | null;
  /** True until the stored session has been loaded from SecureStore. */
  restoring: boolean;
  setSession: (session: Session | null) => void;
  setRestoring: (restoring: boolean) => void;
}

export const useStore = create<AppState>((set) => ({
  session: null,
  restoring: true,
  setSession: (session) => set({ session }),
  setRestoring: (restoring) => set({ restoring }),
}));
