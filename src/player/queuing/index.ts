/**
 * Queuing entry points (the folder Jellify's queue row imports
 * `removeItemFromQueue` from; the reorder commit itself lives
 * in ./reorder, copied). Scraftie's additions here are the
 * store's writers. As of the publication pass (2026-12-08)
 * there are three, in a deliberate order of trust:
 * commitNowPlayingById is the PRIMARY now-playing
 * publication - synchronous, by playback ID, from the queue
 * the store already holds (see its own comment);
 * syncQueueFromEngine is the locked RECONCILER, still the
 * only routine that publishes the engine's queue ARRAY into
 * the store (queue starts, mutations the store did not make,
 * drift), and it can no longer overwrite an instant commit
 * with a stale read (the guard in syncQueueFromEngineLocked).
 * The sync replaces the correction pass's
 * services/queue-sync.ts, which was deleted with the queue
 * it served.
 *
 * Fix pass (2026-12-08, evening): the sync and the reorder
 * commit now share the queue write lock (./write-lock), so a
 * sync whose engine read began before a drop's engine move
 * can no longer publish after the commit and restore the
 * pre-move order - one writer at a time, in call order.
 * Every actual publish journals its order signature
 * (kind 'queue-sync') so a post-commit overwrite, if one
 * ever happens again, is visible in Settings -> Playback
 * diagnostics instead of silent.
 *
 * Follow-up pass (2026-12-08, night): commitNowPlayingById
 * takes the engine event's index as a hint and the sync
 * prefers the engine's active index, so duplicate songs
 * anchor the copy that is actually playing (item 7, entry
 * IDs in the store); the sync discards reads that straddled
 * a queue mutation and runs one more pass (item 8, order
 * generation in ./write-lock); and this module registers
 * its public sync as the write-lock registry's reconciler
 * for the reorder's abort path (item 6).
 *
 * Playing drag hold pass (2026-12-09): commitNowPlayingById
 * honors the now-playing hold (./write-lock) - while the
 * reorder moves the engine's active entry, the interim
 * successor the engine activates between the remove and
 * the restore never publishes through here; it is
 * journaled as a held transient instead. The sync's
 * reconciler role is unchanged and still lands the settled
 * truth after the lock releases.
 */
import TrackPlayer from 'react-native-track-player'

import { getQueueShared } from '@/services/playback'
import { journalEvent } from '@/services/playback-journal'
import { reconcileQueueEntryIds, usePlayerQueueStore } from '@/stores/player/queue'
import { useStore } from '@/store/use-store'
import {
	activeNowPlayingHold,
	noteQueueOrderChanged,
	orderSignature,
	queueOrderGeneration,
	registerQueueReconciler,
	withQueueWriteLock,
} from './write-lock'

export { default as reorderQueue } from './reorder'

let syncInFlight: Promise<void> | null = null

/**
 * Set by the locked sync body when it discards a stale read
 * (follow-up pass, item 8): the public wrapper below runs
 * one more pass instead of resolving on the discarded read,
 * and removeItemFromQueue drains it after its own lock
 * releases.
 */
let syncNeedsAnotherPass = false

/**
 * The most recent instant commit (see commitNowPlayingById):
 * the track ID it published and when. The locked engine sync
 * below reads it before publishing: a sync whose engine reads
 * BEGAN before an instant commit landed may be holding the
 * PREVIOUS track as "active" (its getActiveTrack resolved
 * before the change), and publishing that after the instant
 * commit would present the old song as current - the exact
 * failure this pass exists to remove. In that case the sync
 * re-reads the active track once before deriving its index.
 */
let lastInstantCommit: { trackId: string; at: number } | null = null

/**
 * Instant now-playing commit (publication pass, 2026-12-08,
 * his directive: preloaded metadata, resolved by playback
 * ID). THE now-playing publication for track changes: given
 * the newly active track's playback ID, derive its queue
 * position by lookup against the queue the store ALREADY
 * holds (every queued track's full record is in the store -
 * nothing is fetched) and publish the index in the same
 * tick. Every surface (player window/text/format, mini
 * player, pinned bar, queue highlight and counter) reads
 * this one store, so one synchronous setState moves them
 * all in ONE commit - no surface can trail another.
 *
 * Returns false when the ID is not in the held queue (the
 * held queue itself is stale - a fresh queue whose first
 * publish has not landed, a radio track): the caller then
 * relies on syncQueueFromEngine, the locked reconciler, to
 * publish the engine's truth as before. When the index is
 * already correct, nothing is published (no re-render).
 */
export function commitNowPlayingById(trackId: string | undefined, indexHint?: number): boolean {
	if (!trackId) return false
	// Publication hold (playing drag hold pass, 2026-12-09):
	// while the reorder moves the engine's ACTIVE entry
	// under the write lock, the span between its remove and
	// its restore leaves the moved track's original
	// successor as the engine's active item, and that
	// interim item's track-change event lands here. It must
	// not publish: the store keeps the moved entry as
	// now-playing across the whole operation, and the
	// reorder's own final publish is the only one. An event
	// naming anything but the moved entry at its
	// destination index is the interim (or a duplicate copy
	// of it); journal it under 'queue-reorder' so a device
	// export proves the hold caught it. A change that
	// arrives for another reason in this span is held the
	// same way and reconciles afterward through the
	// caller's engine sync, which queues behind the same
	// write lock and publishes the settled truth - the
	// generation guard's contract, unchanged. See
	// beginNowPlayingHold in ./write-lock.
	const hold = activeNowPlayingHold()
	if (hold) {
		if (
			trackId !== hold.trackId ||
			(indexHint !== undefined && indexHint !== hold.toIndex)
		) {
			journalEvent(
				'queue-reorder',
				`held transient id=${trackId} index=${indexHint ?? -1} during playing-entry move of id=${hold.trackId} to=${hold.toIndex}`,
			)
		}
		return false
	}
	const state = usePlayerQueueStore.getState()
	if (state.queue.length === 0) return false
	// Duplicate songs (follow-up pass, item 7): a bare ID
	// lookup resolves to the FIRST copy, so when a queue
	// holds the same song twice the anchor, counter, and
	// highlight jump to the wrong copy when the second one
	// plays. The engine event carries the new track's INDEX
	// as well as the track; when the entry at that index is
	// the named track, it is the anchor - the entry that is
	// actually playing. The ID lookup remains the fallback
	// for callers without an index.
	let found = -1
	if (
		indexHint !== undefined &&
		indexHint >= 0 &&
		indexHint < state.queue.length &&
		String(state.queue[indexHint].id) === trackId
	) {
		found = indexHint
	} else {
		found = state.queue.findIndex((t) => String(t.id) === trackId)
	}
	if (found < 0) return false
	lastInstantCommit = { trackId, at: Date.now() }
	if (state.currentIndex !== found) {
		journalEvent(
			'queue-sync',
			`instant publish id=${trackId} currentIndex=${found} entry=${state.queueEntryIds[found] ?? 'none'}`,
		)
		usePlayerQueueStore.setState({ currentIndex: found })
	}
	return true
}

/**
 * The sync body. Assumes the queue write lock is held (the
 * public wrapper and removeItemFromQueue arrange that):
 * read the engine's queue and active track and commit them
 * to the store together - the queue array, the current index
 * re-derived by the active track's ID against that same
 * array, and the queue source label - one setState, so no
 * surface can observe the queue and the index out of sync.
 * Publishes nothing when the ID sequence, the index, and the
 * label are unchanged, so subscribers do not re-render on
 * redundant engine reads.
 */
async function syncQueueFromEngineLocked(): Promise<void> {
	try {
		const beganAt = Date.now()
		// Staleness guard (follow-up pass, item 8 - Claude's
		// "lost sync"): the order generation is bumped by
		// every queue mutation, including the ones that never
		// take the write lock (shuffle, queue build, radio).
		// Snapshot it before the reads; a mismatch after them
		// means this read straddled a mutation and its queue
		// or active track may predate it - discard the read
		// and let the wrapper run one more pass against the
		// settled state.
		const generationAtStart = queueOrderGeneration()
		const readActive = async () => {
			const [t, i] = await Promise.all([
				TrackPlayer.getActiveTrack().catch(() => null),
				TrackPlayer.getActiveTrackIndex().catch(() => null),
			])
			return { track: t, index: i ?? -1 }
		}
		const [queue, activeInitial] = await Promise.all([getQueueShared(), readActive()])
		let active = activeInitial.track
		let activeIndex = activeInitial.index
		// Instant-commit guard (publication pass): if an
		// instant commit landed after this sync's reads began
		// and names a different track than the one just read,
		// the read may predate the change - re-read the active
		// track once so this reconciler can never publish the
		// previous song over the instant commit's publication.
		if (
			lastInstantCommit &&
			lastInstantCommit.at >= beganAt &&
			(!active || String(active.id) !== lastInstantCommit.trackId)
		) {
			const fresh = await readActive()
			if (fresh.track) {
				active = fresh.track
				activeIndex = fresh.index
			}
		}
		if (queueOrderGeneration() !== generationAtStart) {
			syncNeedsAnotherPass = true
			journalEvent(
				'queue-sync',
				'discarded stale read (queue changed mid-read) - another pass scheduled',
			)
			return
		}
		const state = usePlayerQueueStore.getState()
		const activeId = active ? String(active.id) : null
		// Anchor derivation (follow-up pass, item 7): prefer
		// the engine's own active INDEX when the entry there
		// is the active track - with duplicate songs the ID
		// lookup alone would anchor the first copy.
		const found =
			activeId == null
				? -1
				: activeIndex >= 0 &&
					  activeIndex < queue.length &&
					  String(queue[activeIndex].id) === activeId
					? activeIndex
					: queue.findIndex((t) => String(t.id) === activeId)
		const currentIndex = found >= 0 ? found : undefined
		const queueRef = useStore.getState().queueSource
		const sameOrder =
			state.queue.length === queue.length &&
			state.queue.every((t, i) => String(t.id) === String(queue[i].id))
		if (sameOrder && state.currentIndex === currentIndex && state.queueRef === queueRef) {
			return
		}
		journalEvent(
			'queue-sync',
			`publish sig=${orderSignature(queue)} currentIndex=${currentIndex} len=${queue.length}`,
		)
		usePlayerQueueStore.setState({
			queue: sameOrder ? state.queue : queue,
			// Entry IDs (item 7): unchanged order keeps its
			// IDs untouched; a changed order reconciles them
			// against the entries it replaces, so an entry
			// keeps its identity across this publish.
			queueEntryIds:
				sameOrder && state.queueEntryIds.length === queue.length
					? state.queueEntryIds
					: reconcileQueueEntryIds(queue, state.queue, state.queueEntryIds),
			currentIndex,
			queueRef,
		})
	} catch {
		// Engine not ready yet; the next event retries.
	}
}

/**
 * Read the engine's queue and active track and commit them
 * to the store together (see syncQueueFromEngineLocked).
 * Concurrent calls share one in-flight run - and since the
 * follow-up pass (item 8), that run includes any extra pass
 * a discarded stale read schedules, so a caller who arrived
 * during a mutation still resolves on post-mutation state
 * instead of being handed the stale in-flight read. Called
 * on sheet mount, on every engine track-change event, and
 * after queue mutations that bypass the store (shuffle
 * toggles, removals).
 */
export function syncQueueFromEngine(): Promise<void> {
	if (syncInFlight) return syncInFlight
	syncInFlight = (async () => {
		try {
			let passes = 0
			do {
				syncNeedsAnotherPass = false
				await withQueueWriteLock(syncQueueFromEngineLocked)
				passes++
			} while (syncNeedsAnotherPass && passes < 3)
		} finally {
			syncInFlight = null
		}
	})()
	return syncInFlight
}

// The reorder's abort path asks for a reconciliation after
// its lock releases without importing this module (it is
// re-exported from here - a static cycle). Registration is
// the write-lock module's registry; see item 6 there.
registerQueueReconciler(syncQueueFromEngine)

/** Remove the track at `index` from the engine queue, then re-sync the store. */
export async function removeItemFromQueue(index: number): Promise<void> {
	await withQueueWriteLock(async () => {
		noteQueueOrderChanged()
		await TrackPlayer.remove(index).catch(() => {})
		await syncQueueFromEngineLocked()
	})
	// If the locked sync above discarded a stale read, run
	// the scheduled extra pass now that the lock is free.
	if (syncNeedsAnotherPass) {
		syncNeedsAnotherPass = false
		void syncQueueFromEngine()
	}
}
