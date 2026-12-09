/**
 * Player controls seam for the copied Jellify queue: their row
 * calls `skip` from their player/controls module; here it is
 * the thinnest possible wrapper over react-native-track-player
 * (their engine is react-native-nitro-player).
 */
import TrackPlayer from 'react-native-track-player'

import { commitNowPlayingById } from './queuing'
import { withQueueWriteLock } from './queuing/write-lock'
import { usePlayerQueueStore } from '../stores/player/queue'

/**
 * Skip playback to the track at `index` in the queue.
 *
 * Publication pass (2026-12-08): the tap KNOWS its target -
 * the row's index into the store's queue, and the full record
 * sitting at it - so the now-playing publication commits
 * synchronously from that record's playback ID in the same
 * tick as the tap, instead of waiting for the engine's
 * track-change event and a store re-derivation to catch up
 * (the queue-tap lag he filmed: the counter trailing ~1s
 * behind the tap). The engine skip follows; its event and
 * the reconciler confirm the same publication.
 *
 * Follow-up pass (2026-12-08, night - race audit hole 3):
 * the publication above was UNSERIALIZED. It read the tapped
 * index against whatever order the store held at tap time
 * and posted the engine skip immediately - so a tap that
 * landed while a drop's reorder was queued behind the write
 * lock resolved its index against the PRE-drop order and the
 * engine played a different song than the row tapped. The
 * skip now runs under the same write lock as the reorder and
 * the sync: the tap captures its target's identity (song ID
 * and, per item 7, its ENTRY ID) at tap time, and inside the
 * lock the target is re-resolved to the index that entry
 * occupies NOW - in the order the engine will apply the
 * skip against - before the instant commit and the engine
 * skip are issued. On an idle lock this still runs in the
 * tap's own tick for practical purposes (the chain is a
 * resolved promise); under contention it waits its turn,
 * which is the price of playing the song that was tapped.
 * If the tapped entry has left the queue entirely (the queue
 * was replaced mid-flight), the skip does nothing rather
 * than guess. The deadlock rule from write-lock.ts holds:
 * nothing in here calls the public syncQueueFromEngine -
 * commitNowPlayingById only setStates, and the engine skip
 * is not a store writer.
 */
export const skip = async (index: number): Promise<void> => {
	const atTap = usePlayerQueueStore.getState()
	const target = atTap.queue[index]
	if (!target) return
	const targetId = String(target.id)
	const targetEntryId = atTap.queueEntryIds[index]
	await withQueueWriteLock(async () => {
		const state = usePlayerQueueStore.getState()
		let resolved = targetEntryId ? state.queueEntryIds.indexOf(targetEntryId) : -1
		if (resolved < 0) {
			resolved = state.queue.findIndex((t) => String(t.id) === targetId)
		}
		if (resolved < 0) return
		commitNowPlayingById(targetId, resolved)
		await TrackPlayer.skip(resolved)
	})
}
