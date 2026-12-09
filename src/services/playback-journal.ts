import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Interruption diagnostics journal — a small persisted ring buffer
 * of the last MAX_ENTRIES interruption-relevant events, surfaced
 * read-only in Settings ("Playback diagnostics").
 *
 * Why this exists (2026-12-07, late): after the interruption
 * rework, the user reported "music played through a video, then
 * paused when I came back to the app." A first audit concluded
 * the pause had landed when the video took focus and was merely
 * discovered on return; the user corrected that reading (two
 * different songs happened to sit at the same 0:13 mark), and
 * the pause HAD in fact landed ~13s late, on foregrounding —
 * the fade-out ramp's JS timers are frozen while the app is
 * backgrounded (see playback-service.ts). Perception and
 * mechanism are hard to separate after the fact, so the handler
 * journals what it actually sees and does: every RemoteDuck
 * payload, every intent transition, every ramp's start /
 * completion / supersede, every pause/play the service or the
 * deliberate controls issue (pause-issued entries carry the
 * elapsed time since the loss that caused them), and app
 * foreground/background transitions — each timestamped AT THE
 * MOMENT OF THE CALL, not when the write below lands, so a late
 * pause shows up as an honest gap between timestamps. If
 * anything like it recurs, the journal holds the ground truth.
 *
 * Dependency-light on purpose (AsyncStorage only): the playback
 * service can run in a headless context, and this module must
 * never import the intent/service modules (they import it).
 * Writes are fire-and-forget, serialized through a promise chain
 * so concurrent appends from event handlers can't interleave.
 */

export interface JournalEntry {
  /** Epoch milliseconds. */
  t: number;
  kind: string;
  detail: string;
}

const KEY = 'scraftie.playback-journal.v1';
const MAX_ENTRIES = 50;

let entries: JournalEntry[] | null = null;
let writeChain: Promise<void> = Promise.resolve();

async function readStored(): Promise<JournalEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as JournalEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function ensureLoaded(): Promise<void> {
  if (entries) return;
  entries = (await readStored()).slice(-MAX_ENTRIES);
}

/**
 * Union of two entry lists, deduped by full identity and ordered
 * by timestamp. The journal is written from TWO JS contexts —
 * the UI process and the headless playback-service process —
 * each holding its own in-memory copy over the same storage key.
 * Merging on read (and on write, below) keeps either side from
 * going stale or clobbering the other's entries: without it, the
 * Settings viewer showed the UI copy exactly as it stood when
 * the screen first loaded it, and an export printed that same
 * snapshot no matter when it was pressed (his discovery,
 * 2026-12-08 — the export he sent ended at the minute he had
 * opened the screen, missing the events he had just caused).
 */
function mergeEntries(a: JournalEntry[], b: JournalEntry[]): JournalEntry[] {
  const seen = new Set<string>();
  const out: JournalEntry[] = [];
  for (const e of [...a, ...b]) {
    const k = `${e.t}|${e.kind}|${e.detail}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  out.sort((x, y) => x.t - y.t);
  return out.slice(-MAX_ENTRIES);
}

/** Append one event. Never throws, never blocks the caller. */
export function journalEvent(kind: string, detail: string): void {
  // Stamp at call time. The write chain is async, and in the
  // exact situations this journal exists for (app backgrounded,
  // timers frozen, writes queued) the gap between an event
  // happening and its write executing can be seconds — stamping
  // inside the chain would smear the very lateness we need to
  // measure.
  const t = Date.now();
  writeChain = writeChain
    .then(async () => {
      await ensureLoaded();
      // Re-read and merge before appending, so an append from
      // this context can't clobber entries the other context
      // wrote since this copy was loaded.
      entries = mergeEntries(await readStored(), entries ?? []);
      entries = [...entries, { t, kind, detail }].slice(-MAX_ENTRIES);
      try {
        await AsyncStorage.setItem(KEY, JSON.stringify(entries));
      } catch {}
    })
    .catch(() => {});
}

export async function loadJournal(): Promise<JournalEntry[]> {
  await writeChain.catch(() => {});
  await ensureLoaded();
  return [...(entries ?? [])];
}

/**
 * The CURRENT journal, re-read from storage and merged with this
 * context's in-memory copy. This is what the Settings viewer and
 * the export must use: loadJournal() alone can serve a copy that
 * predates everything the headless playback context recorded
 * since this process first loaded the journal.
 */
export async function reloadJournal(): Promise<JournalEntry[]> {
  await writeChain.catch(() => {});
  await ensureLoaded();
  entries = mergeEntries(await readStored(), entries ?? []);
  return [...entries];
}

export async function clearJournal(): Promise<void> {
  writeChain = writeChain
    .then(async () => {
      entries = [];
      try {
        await AsyncStorage.removeItem(KEY);
      } catch {}
    })
    .catch(() => {});
  await writeChain;
}

/**
 * Header + entries for the exported diagnostics text
 * (Settings → "Export diagnostics", shared as text content).
 * The entries section is formatJournal unchanged; the header
 * just says which app version produced it and when it was
 * exported, so a copy the user sends around still explains
 * itself.
 */
export function formatJournalExport(
  list: JournalEntry[],
  appVersion: string,
  exportedAt: Date,
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${exportedAt.getFullYear()}-${pad(exportedAt.getMonth() + 1)}-${pad(exportedAt.getDate())} ` +
    `${pad(exportedAt.getHours())}:${pad(exportedAt.getMinutes())}:${pad(exportedAt.getSeconds())}`;
  return [
    'Scraftie Music — playback diagnostics',
    `App version: ${appVersion}`,
    `Exported: ${stamp}`,
    `Entries: ${list.length} (last ${MAX_ENTRIES} kept)`,
    '',
    formatJournal(list),
    '',
  ].join('\n');
}

/** One line per entry, oldest first: "20:46:12  duck-event  paused=true …" */
export function formatJournal(list: JournalEntry[]): string {
  if (list.length === 0) return 'No interruption events recorded yet.';
  return list
    .map((e) => {
      const time = new Date(e.t).toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      return `${time}  ${e.kind}  ${e.detail}`;
    })
    .join('\n');
}
