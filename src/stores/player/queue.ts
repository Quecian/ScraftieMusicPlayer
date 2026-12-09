/**
 * Copied from Jellify (https://github.com/Jellify-Music/App),
 * MIT License - see reference/jellify-queue/LICENSE. Brought in
 * 2026-12-08 when the queue was replaced with a direct port of
 * Jellify's queue at the user's direction.
 *
 * Seams translated for Scraftie's stack (everything else is
 * their code):
 * - TrackItem (react-native-nitro-player) -> Track
 *   (react-native-track-player); RepeatMode likewise.
 * - Their `Queue` ref type (a Jellyfin source label) -> our
 *   queue source label string (store/use-store's queueSource).
 * - Persistence REMOVED: their store wraps this state in
 *   zustand/persist over react-native-mmkv. Scraftie does not
 *   persist its queue (no native dependency added, no feature
 *   he never asked for), so the store is in-memory only - same
 *   fields, same setters, same selector hooks.
 * - useCurrentTrackItemDto is not carried over: it maps the
 *   current track through Jellify's Jellyfin DTO mapper, which
 *   has no equivalent here; Scraftie's consumers use the
 *   Track itself (useCurrentTrack).
 * - queueEntryIds is a Scraftie addition (follow-up pass,
 *   2026-12-08, item 7 - Claude's duplicate-songs bug): a
 *   parallel array giving every queue ENTRY its own unique
 *   ID, so a queue holding the same song twice can tell its
 *   copies apart. The engine never sees these IDs (they live
 *   only in this store, aligned by position with `queue`);
 *   the now-playing anchor resolves the entry at the engine
 *   event's index, never the first song-ID match. See
 *   reconcileQueueEntryIds below.
 */
import { create } from 'zustand'
import { RepeatMode, Track } from 'react-native-track-player'
import { useShallow } from 'zustand/react/shallow'

type PlayerQueueStore = {
	shuffled: boolean
	setShuffled: (shuffled: boolean) => void

	repeatMode: RepeatMode
	setRepeatMode: (repeatMode: RepeatMode) => void

	queueRef: string | undefined
	setQueueRef: (queueRef: string | undefined) => void

	unShuffledQueue: Track[]
	setUnshuffledQueue: (unShuffledQueue: Track[]) => void

	queue: Track[]
	setQueue: (queue: Track[]) => void

	/** Entry IDs aligned by position with `queue` (see header). */
	queueEntryIds: string[]
	setQueueEntryIds: (queueEntryIds: string[]) => void

	currentIndex: number | undefined
	setCurrentIndex: (index: number | undefined) => void
}

let entrySeq = 0

/** Mint `count` fresh queue-entry IDs (in-session uniqueness only; never persisted). */
export function mintQueueEntryIds(count: number): string[] {
	return Array.from({ length: count }, () => `entry-${++entrySeq}`)
}

/**
 * Derive the entry IDs for a queue the store is about to
 * adopt (`next`) from the entries it replaces (`prev` +
 * `prevEntryIds`), so an entry keeps its identity across the
 * reorder commit, the engine sync, and removals. Matching,
 * per position of `next`, in order: prefer the still-unused
 * old entry AT THE SAME POSITION when its song ID matches
 * (the no-move and natural-advance cases); else the NEAREST
 * still-unused old entry with the same song ID (a moved or
 * shuffled entry - for a single drag this is exact, and for
 * duplicates it hands the moved copy its own ID back); else
 * mint a fresh ID (a genuinely new entry). The result always
 * has `next.length` unique IDs.
 */
export function reconcileQueueEntryIds(
	next: readonly Track[],
	prev: readonly Track[],
	prevEntryIds: readonly string[],
): string[] {
	const used = new Set<number>()
	return next.map((track, i) => {
		const songId = String(track.id)
		if (
			i < prev.length &&
			i < prevEntryIds.length &&
			!used.has(i) &&
			String(prev[i].id) === songId
		) {
			used.add(i)
			return prevEntryIds[i]
		}
		let best = -1
		for (let j = 0; j < prev.length && j < prevEntryIds.length; j++) {
			if (used.has(j) || String(prev[j].id) !== songId) continue
			if (best === -1 || Math.abs(j - i) < Math.abs(best - i)) best = j
		}
		if (best >= 0) {
			used.add(best)
			return prevEntryIds[best]
		}
		return `entry-${++entrySeq}`
	})
}

export const usePlayerQueueStore = create<PlayerQueueStore>()((set) => ({
	shuffled: false,
	setShuffled: (shuffled: boolean) => set({ shuffled }),

	repeatMode: RepeatMode.Off,
	setRepeatMode: (repeatMode: RepeatMode) => set({ repeatMode }),

	queueRef: 'Your library',
	setQueueRef: (queueRef) =>
		set({
			queueRef,
		}),

	unShuffledQueue: [],
	setUnshuffledQueue: (unShuffledQueue: Track[]) =>
		set({
			unShuffledQueue,
		}),

	queue: [],
	setQueue: (queue: Track[]) =>
		set({
			queue,
		}),

	queueEntryIds: [],
	setQueueEntryIds: (queueEntryIds: string[]) =>
		set({
			queueEntryIds,
		}),

	currentIndex: undefined,
	setCurrentIndex: (currentIndex: number | undefined) =>
		set({
			currentIndex,
		}),
}))

export const usePlayQueue = () => usePlayerQueueStore(useShallow((state) => state.queue))

export const useShuffle = () => usePlayerQueueStore((state) => state.shuffled)

export const useQueueRef = () => usePlayerQueueStore((state) => state.queueRef)

export const useCurrentTrack = () =>
	usePlayerQueueStore((state) =>
		state.currentIndex !== undefined ? state.queue[state.currentIndex] : undefined,
	)

/**
 * Returns only the current track ID for efficient comparisons.
 * Use this in list items to avoid re-renders when other track properties change.
 */
export const useCurrentTrackId = () =>
	usePlayerQueueStore((state) =>
		state.currentIndex !== undefined ? state.queue[state.currentIndex]?.id : undefined,
	)

/**
 * The current ENTRY's unique ID (follow-up pass, item 7):
 * unlike the track ID, this distinguishes two copies of the
 * same song in one queue.
 */
export const useCurrentEntryId = () =>
	usePlayerQueueStore((state) =>
		state.currentIndex !== undefined ? state.queueEntryIds[state.currentIndex] : undefined,
	)

export const useCurrentIndex = () => usePlayerQueueStore((state) => state.currentIndex)

export const useRepeatMode = () => usePlayerQueueStore((state) => state.repeatMode)

export const setNewQueue = (
	queue: Track[],
	queueRef: string,
	index: number,
	shuffled: boolean,
) => {
	usePlayerQueueStore.setState({
		queue,
		// A built queue is a fresh set of entries: every entry
		// gets its own ID here (follow-up pass, item 7).
		queueEntryIds: mintQueueEntryIds(queue.length),
		queueRef,
		currentIndex: index,
		shuffled,
	})
}

/**
 * Clears the queue and resets the player repeat mode to 'off'. This is useful when the user logs out or switches accounts.
 */
export const clearQueueStore = () => {
	const {
		setShuffled,
		setQueueRef,
		setUnshuffledQueue,
		setQueue,
		setQueueEntryIds,
		setCurrentIndex,
		setRepeatMode,
	} = usePlayerQueueStore.getState()

	setShuffled(false)
	setQueueRef(undefined)
	setUnshuffledQueue([])
	setQueue([])
	setQueueEntryIds([])
	setCurrentIndex(undefined)
	setRepeatMode(RepeatMode.Off)
}

export const updateQueueTracks = (updatedTracks: Track[]) => {
	const updatedById = new Map(updatedTracks.map((t) => [t.id, t]))
	usePlayerQueueStore.setState((state) => ({
		...state,
		queue: state.queue.map((t) => updatedById.get(t.id) ?? t),
		unShuffledQueue: state.unShuffledQueue.map((t) => updatedById.get(t.id) ?? t),
	}))
}
