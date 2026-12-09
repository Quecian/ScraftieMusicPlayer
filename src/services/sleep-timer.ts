import { userPause } from '@/services/playback-intent';
import { useStore } from '@/store/use-store';

/**
 * Sleep timer — a plain local timer. When it fires, playback pauses.
 * One timer at a time; setting a new one replaces the old.
 */

let handle: ReturnType<typeof setTimeout> | null = null;

export function setSleepTimer(minutes: number): void {
  cancelSleepTimer();
  const endsAt = Date.now() + minutes * 60_000;
  useStore.getState().setSleepTimerEndsAt(endsAt);
  handle = setTimeout(() => {
    handle = null;
    useStore.getState().setSleepTimerEndsAt(null);
    // A deliberate pause, recorded as such in playback-intent: a
    // focus regain landing after the timer fires must not resume
    // over it.
    void userPause();
  }, minutes * 60_000);
}

export function cancelSleepTimer(): void {
  if (handle) {
    clearTimeout(handle);
    handle = null;
  }
  useStore.getState().setSleepTimerEndsAt(null);
}
