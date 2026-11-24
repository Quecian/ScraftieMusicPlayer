/**
 * Runtime state for the embedded Tailscale node.
 * Kept dependency-free on purpose: subsonic.ts reads this without
 * creating an import cycle with the zustand store.
 */

export interface TailnetStatus {
  started: boolean;
  needsAuth: boolean;
  authURL?: string;
  proxyPort?: number;
  target?: string;
  error?: string;
}

let status: TailnetStatus = { started: false, needsAuth: false };
const listeners = new Set<(s: TailnetStatus) => void>();

export function getTailnetStatus(): TailnetStatus {
  return status;
}

export function setTailnetStatus(next: TailnetStatus): void {
  status = next;
  for (const fn of listeners) fn(status);
}

export function subscribeTailnet(fn: (s: TailnetStatus) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Base URL the app should actually talk to when the node is up. */
export function proxyBaseUrl(): string | null {
  if (status.started && status.proxyPort) return `http://127.0.0.1:${status.proxyPort}`;
  return null;
}
