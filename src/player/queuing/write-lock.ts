/**
 * One writer at a time for the queue store (fix pass,
 * 2026-12-08, evening).
 *
 * The copied Jellify store has exactly two writers: the
 * reorder commit (./reorder) and the engine sync
 * (syncQueueFromEngine in ./index). They were not serialized:
 * a sync whose engine read began before a drop's
 * TrackPlayer.move could publish AFTER the reorder commit
 * and restore the pre-move order to the store - the commit
 * chain's checkpoint (d). This module is a plain promise
 * chain both writers hold for their whole
 * read-modify-publish sequence, so a sync that starts before
 * a reorder runs after it and reads the post-move engine
 * state (or a reorder that starts during a sync waits for
 * the sync's publish before capturing its "previous" queue).
 * One writer only, in call order.
 *
 * Callers must use the *Locked internals of their siblings
 * while holding the lock - awaiting the public wrapper of
 * another writer from inside the lock deadlocks the chain.
 */

let chain: Promise<void> = Promise.resolve()

export function withQueueWriteLock<T>(fn: () => Promise<T>): Promise<T> {
	const run = chain.then(() => fn())
	chain = run.then(
		() => undefined,
		() => undefined,
	)
	return run
}

/**
 * Queue-order generation (follow-up pass, 2026-12-08, item 8 -
 * Claude's "lost sync"). A plain counter bumped by EVERY
 * operation that changes the engine queue's order or contents:
 * queue builds, shuffles, removals, reorders, radio's wholesale
 * replacement. The engine sync (./index) snapshots it before
 * its reads and compares after. The hazard is the order-
 * changers that mutate the ENGINE queue without taking this
 * lock at all (shuffle, queue build, radio): a sync whose
 * locked read began before a shuffle could otherwise publish
 * the pre-shuffle order it read, or trust a pre-shuffle
 * active track. A generation mismatch tells the sync its
 * read is stale: it discards it and schedules one more pass.
 * Locked writers bump too (harmless - their sections cannot
 * overlap a sync's locked read, so the guard simply never
 * fires for them).
 */
let orderGeneration = 0

export function noteQueueOrderChanged(): void {
	orderGeneration++
}

export function queueOrderGeneration(): number {
	return orderGeneration
}

/**
 * Now-playing publication hold (playing drag hold pass,
 * 2026-12-09). Set ONLY by the reorder (./reorder), only
 * inside this lock, only for a move of the engine's ACTIVE
 * entry, and always cleared before that locked section
 * ends - it is a span inside one writer's section, never a
 * standing suppression other code toggles.
 *
 * Why it exists: moving the active entry is a REMOVE plus
 * an INSERT, and for the span between them the engine's
 * active item is the moved track's ORIGINAL SUCCESSOR.
 * The track-change event for that interim item reaches
 * commitNowPlayingById (./index) while the reorder is
 * still in flight; without the hold it publishes, and
 * every surface names the successor for a beat (the
 * frame-verified Dollar Weight flicker, 2026-12-09 09:54).
 * While the hold stands, commitNowPlayingById publishes
 * nothing and journals the interim as a held transient;
 * the reorder's own final publish is the operation's only
 * publication. A track change that arrives for another
 * reason inside the span is held the same way and
 * reconciles afterward through the engine sync, which
 * queues behind this same lock and publishes the settled
 * truth - the generation guard's contract, unchanged.
 */
let nowPlayingHold: { trackId: string; toIndex: number } | null = null

export function beginNowPlayingHold(trackId: string, toIndex: number): void {
	nowPlayingHold = { trackId, toIndex }
}

export function endNowPlayingHold(): void {
	nowPlayingHold = null
}

export function activeNowPlayingHold(): { trackId: string; toIndex: number } | null {
	return nowPlayingHold
}

/**
 * Post-lock reconciler registry (follow-up pass, item 6). The
 * reorder's abort path needs an engine sync to run AFTER its
 * lock releases, but the sync lives in ./index, which
 * re-exports the reorder - a static import either way would
 * close a module cycle. Instead ./index registers its public
 * sync here at load, and any queuing module can request a
 * reconciliation without importing it. If nothing has
 * registered yet (module load order), the request is a no-op
 * and the next natural sync heals the state, as before.
 */
let reconciler: (() => Promise<void>) | null = null

export function registerQueueReconciler(fn: () => Promise<void>): void {
	reconciler = fn
}

export function requestQueueReconcile(): void {
	if (reconciler) void reconciler().catch(() => {})
}

/**
 * Compact order fingerprint for the diagnostics journal:
 * length plus a rolling hash of the track-ID sequence, so a
 * journal reader can tell whether two publications carry the
 * same order without dumping whole queues (500 tracks is the
 * design max). Not a security hash - a change detector.
 */
export function orderSignature(queue: readonly { [key: string]: unknown }[]): string {
	let hash = 0
	for (const track of queue) {
		const s = String(track.id)
		for (let i = 0; i < s.length; i++) {
			hash = (hash * 31 + s.charCodeAt(i)) | 0
		}
		// Separator step, so 'ab'+'c' and 'a'+'bc' differ.
		hash = (hash * 31 + 124) | 0
	}
	return `${queue.length}:${hash}`
}
