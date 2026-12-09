/**
 * Copied from Jellify (https://github.com/Jellify-Music/App),
 * MIT License - see reference/jellify-queue/LICENSE. Brought in
 * 2026-12-08 when the queue was replaced with a direct port of
 * Jellify's queue at the user's direction.
 *
 * The ONE seam translated is the engine. Their version gates
 * on a Nitro PlayerQueue playlist id and reorders inside that
 * playlist by track id; react-native-track-player has a
 * single queue, so the gate drops and the reorder is
 * TrackPlayer.move. The sequence is theirs, unchanged:
 * remember the current track by identity, perform the engine
 * reorder, read the ACTUAL queue back, re-derive the current
 * index by track ID, and commit queue + index in one setState.
 *
 * Fix pass (2026-12-08, evening - the copied queue's drop
 * reverted to the original slot on device): the sequence now
 * runs under the queue write lock (./write-lock), so the
 * engine sync cannot publish over the commit, and every
 * checkpoint journals to the playback diagnostics
 * (services/playback-journal, Settings -> Playback
 * diagnostics): the reorder event's from/to, the move's
 * success or failure, the read-back's order signature, and
 * the committed signature. The read-back is also VERIFIED
 * against the permutation the move should have produced; a
 * mismatch re-reads once before committing, so what the
 * store publishes is the engine's actual order, never an
 * assumption. A failed move no longer rejects silently into
 * DraxList's callback - it journals and still commits the
 * read-back truth.
 *
 * Publication pass (2026-12-08, night): the commit now
 * publishes TWICE at most and normally once - an OPTIMISTIC
 * publication of the drop's deterministic permutation,
 * synchronously at the start of the locked section (so the
 * header counter never falls back to the pre-drop index
 * while the sheet's drag state clears - the 38 -> 3 -> 38
 * flicker), then the read-back verification, which publishes
 * again ONLY if the engine's truth disagrees. See the
 * OPTIMISTIC PUBLISH comment in the body.
 *
 * Follow-up pass (2026-12-08, night): entry IDs ride the
 * commit (item 7 - the optimistic publish permutes them
 * positionally, the anchor and the final publish resolve by
 * entry, the read-back reconciles them against the pre-drop
 * entries); an abort (a thrown read-back) schedules an
 * engine reconciliation after the lock releases instead of
 * leaving the optimistic order standing (item 6); and the
 * order generation is bumped for the sync's staleness guard
 * (item 8). Item 9 (Claude's "delayed drop") was EVALUATED
 * and left as is: the optimistic publish stays INSIDE the
 * lock. Moving it ahead of the lock reopens two races - an
 * in-flight sync could publish the pre-move engine order
 * over it (its guard protects the active index, not the
 * order: the flicker class the publication pass removed),
 * and a second drop's optimistic publish could land between
 * this drop's state capture and its locked section, making
 * this drop's from/to indices address the wrong entries.
 * The lock's FIFO order is what makes the indices
 * meaningful; the delay it costs is bounded by one sync's
 * engine read. Full reasoning in IMPLEMENTATION_NOTES.md.
 *
 * Drag visual fix pass (2026-12-08, late night - his
 * 22:17 report: after a reshuffle the AUDIO did not match
 * the displayed rows, while every UI surface agreed with
 * the display): the engine reorder is now a REMOVE plus an
 * INSERT instead of TrackPlayer.move, and the read-back
 * verification compares the engine's order against the
 * DISPLAYED order entry by entry, on a bounded re-read
 * loop, journaling both order signatures on any divergence
 * (the old form re-read once and committed the second read
 * either way, unexamined). The audit that convicted move()
 * - KotlinAudio v2.1.0's QueuedAudioPlayer.move updates its
 * JS-visible queue list with a different permutation than
 * the one it commands ExoPlayer for an upward move, and
 * getQueue() reads the list, never the timeline - is in
 * IMPLEMENTATION_NOTES.md with the frame-verified test
 * case (Archive Mix, WAIT FOR U up two slots). The
 * publication design is unchanged: write lock, optimistic
 * publish, read-back wins.
 *
 * Merged onto the reconciled baseline 2026-12-09 (this
 * tree is DeGarrius's own, carrying the external Claude
 * session's changes - build stamp '2026-12-09 claude hold
 * fix'): Claude's stale-index guard and the positional-
 * splice optimistic publish below are PRESERVED exactly;
 * the remove-plus-insert engine reorder and the bounded
 * verification are the drag visual fix pass's, and the
 * verification's comparison runs on queue ENTRY identity
 * where the store's entry IDs are aligned (a bare song-ID
 * sequence cannot distinguish duplicate entries), falling
 * back to the positional song-ID sequence otherwise.
 *
 * Playing drag hold pass (2026-12-09, his 09:54 verdict on
 * the merged build: "That worked, kind of, but now, it
 * will play another song for a split second before it
 * plays the right song"): moving the PLAYING entry left
 * one seam in the remove plus insert - between the remove
 * and the restore skip, the engine's active item is the
 * moved track's original successor, and it both PUBLISHED
 * (frame-verified: highlight, counter, and pinned bar
 * naming Dollar Weight for a beat after Still Alright was
 * dragged up one slot, even while paused) and, when
 * playing, SOUNDED for a split second. For playing-entry
 * moves only, the engine is now PAUSED across the whole
 * remove + insert + restore and the publication HOLD
 * (./write-lock) stands for the same span, so the interim
 * item can neither sound nor publish; the store keeps the
 * moved entry as now-playing throughout, and this commit's
 * own final publish remains the operation's only one. The
 * non-playing path is byte-identical to the merged build.
 *
 * Hold resume fix pass (2026-12-09, his device report on
 * the hold build, from measuring the 12:43 recording's own
 * audio track - ffmpeg silencedetect at -45 dB plus 50 ms
 * RMS windows: four dropouts to digital silence on
 * playing-song drops, 9.20-9.50s, 11.08-11.45s,
 * 12.79-12.98s, 14.68-14.95s, i.e. 190-370 ms, the first
 * two drops under the threshold - and his words: the
 * resume lands "about a quarter of a second behind"): two
 * narrowings, playing-entry moves only. (1) The position
 * is captured AFTER the pause settles, not before it: the
 * engine played on across the old capture-to-pause gap,
 * so the restore rewound to a stale point; the post-pause
 * read is the true last-heard stop point, and the journal
 * keeps the pre-pause read beside it as the offset the
 * old order would have rewound by. (2) Playback resumes
 * immediately after the restore skip lands and the moved
 * track is confirmed as the engine's active item, BEFORE
 * the read-back verification loop - verification is
 * read-only and needs no pause, so it no longer sits
 * inside the audible span. The publication hold is NOT
 * narrowed: it still spans the whole locked section,
 * verification included, released in the finally as
 * before. The journal now carries the measured pause span
 * (pauseSpanMs) on the restore line, so a future
 * recording's silences can be checked against the log
 * line for the same drop. The non-playing path remains
 * byte-identical.
 */
import { reconcileQueueEntryIds, usePlayerQueueStore } from '../../stores/player/queue'
import TrackPlayer, { State, type Track } from 'react-native-track-player'
import { QueueOrderMutation } from '../interfaces'
import { journalEvent } from '../../services/playback-journal'
import {
	beginNowPlayingHold,
	endNowPlayingHold,
	noteQueueOrderChanged,
	orderSignature,
	requestQueueReconcile,
	withQueueWriteLock,
} from './write-lock'

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The ID sequence a from -> to move produces, for read-back verification. */
function idsAfterMove(ids: string[], fromIndex: number, toIndex: number): string[] {
	const next = [...ids]
	const [moved] = next.splice(fromIndex, 1)
	next.splice(toIndex, 0, moved)
	return next
}

const reorderQueue = async ({ fromIndex, toIndex }: QueueOrderMutation) => {
	journalEvent('queue-reorder', `event from=${fromIndex} to=${toIndex}`)
	// Abort reconciliation (follow-up pass, item 6): set when
	// the locked section below throws (the read-back is the
	// realistic source - the move's own failure is caught
	// inside). The optimistic order must not be left standing
	// unreconciled; the sync runs after the lock releases.
	let aborted = false
	await withQueueWriteLock(async () => {
		// Playing-entry publication hold (playing drag hold
		// pass): set in the movingCurrent branch below,
		// released in the finally so it can never outlive
		// this locked section, whatever the section does.
		let nowPlayingHeld = false
		try {
			if (fromIndex !== toIndex) noteQueueOrderChanged()
			const {
				queue: prevQueue,
				currentIndex: prevIndex,
				queueEntryIds: prevEntryIds,
			} = usePlayerQueueStore.getState()
			if (
				fromIndex < 0 ||
				toIndex < 0 ||
				fromIndex >= prevQueue.length ||
				toIndex >= prevQueue.length
			) {
				journalEvent(
					'queue-reorder',
					`rejected stale indices from=${fromIndex} to=${toIndex} len=${prevQueue.length}`,
				)
				return
			}
			const currentTrack = prevIndex !== undefined ? prevQueue[prevIndex] : undefined
			const dragged = prevQueue[fromIndex]
			journalEvent(
				'queue-reorder',
				`begin len=${prevQueue.length} dragged=${dragged ? String(dragged.id) : 'none'} ` +
					`current=${currentTrack ? String(currentTrack.id) : 'none'} sig=${orderSignature(prevQueue)}`,
			)

			// OPTIMISTIC PUBLISH (publication pass, 2026-12-08 -
			// the drop-commit counter flicker, 38 -> 3 -> 38).
			// The drop's permutation is deterministic, so the
			// store publishes it NOW, synchronously, before any
			// engine round trip: queue + ID-derived index in one
			// setState. Before this, the first publication
			// waited for the move AND the read-back, while the
			// queue sheet tore down its ephemeral drag state at
			// drag end - for that whole gap the header counter
			// fell back to the PRE-drop committed index (the
			// dragged song's original slot), then snapped to
			// the drop slot when the commit finally landed.
			// Now the store already carries the drop's outcome
			// when the drag state clears, so counter, highlight,
			// and list agree in the same publication and no
			// intermediate value can paint. The read-back
			// verification below still runs and still wins on
			// any disagreement - the end state is the engine's
			// truth exactly as before; only the timing changed.
			if (fromIndex !== toIndex && dragged) {
				// IMPORTANT: move the actual array entry by position.
				// Rebuilding through a Map keyed by Track.id is lossy:
				// queues may contain the same song more than once, and a
				// Map retains only one object per ID. That can silently
				// substitute/collapse entries and make the UI disagree
				// with the native player queue.
				const optimisticQueue = [...prevQueue]
				const [movedTrack] = optimisticQueue.splice(fromIndex, 1)
				optimisticQueue.splice(toIndex, 0, movedTrack)
				// Entry IDs (follow-up pass, item 7) permute
				// POSITIONALLY with the same move - with
				// duplicate songs the by-ID map above cannot
				// tell the copies apart, but the entry array
				// can: the dragged copy's ID lands in the drop
				// slot.
				const optimisticEntryIds =
					prevEntryIds.length === prevQueue.length
						? idsAfterMove(prevEntryIds, fromIndex, toIndex)
						: prevEntryIds
				// The optimistic index follows the playing
				// ENTRY through the move's arithmetic when
				// its slot is known (follow-up pass, item 7:
				// an ID lookup would anchor the first copy of
				// a duplicated song); the ID lookup remains
				// the fallback.
				const optimisticIndex =
					prevIndex !== undefined
						? prevIndex === fromIndex
							? toIndex
							: fromIndex < prevIndex && prevIndex <= toIndex
								? prevIndex - 1
								: toIndex <= prevIndex && prevIndex < fromIndex
									? prevIndex + 1
									: prevIndex
						: currentTrack
							? optimisticQueue.findIndex(
									(t) => String(t.id) === String(currentTrack.id),
								)
							: -1
				if (
					optimisticQueue.length === prevQueue.length &&
					(optimisticIndex !== -1 || !currentTrack)
				) {
					usePlayerQueueStore.setState((state) => ({
						...state,
						queue: optimisticQueue,
						queueEntryIds: optimisticEntryIds,
						currentIndex: optimisticIndex !== -1 ? optimisticIndex : prevIndex,
					}))
					journalEvent(
						'queue-reorder',
						`optimistic publish sig=${orderSignature(optimisticQueue)} currentIndex=${optimisticIndex !== -1 ? optimisticIndex : prevIndex}`,
					)
				}
			}

			// ENGINE REORDER (drag visual fix pass): a REMOVE
			// plus an INSERT, never TrackPlayer.move. The
			// installed engine stack (react-native-track-player
			// 4.1.2 over KotlinAudio v2.1.0's QueuedAudioPlayer)
			// implements move() as two different permutations
			// in one call: it hands the raw indices to
			// ExoPlayer's moveMediaItem (the timeline that
			// actually plays) and updates its own queue list -
			// the list getQueue() reads back - by re-inserting
			// the item at toIndex for a downward move but
			// toIndex - 1 for an upward one. Whichever of the
			// two the arrayMove model matches, the other
			// diverges by one slot on an upward drag, and a
			// read-back of the list can then certify an order
			// the player does not hold. Remove and insert have
			// no such gap: the same native source applies the
			// identical single-index operation to both
			// representations (queue.removeAt +
			// removeMediaItem; queue.addAll(atIndex) +
			// addMediaSources(atIndex)), so removing the
			// dragged entry and inserting it at toIndex in
			// the shrunken queue lands it at exactly toIndex
			// in the list AND the timeline - the idsAfterMove
			// permutation, either direction, any distance.
			if (fromIndex !== toIndex && dragged) {
				// Dragging the PLAYING entry: removing the
				// engine's current item advances playback to
				// the next one, so capture where it was and
				// land back on it at its new slot right after
				// the insert.
				const movingCurrent = prevIndex === fromIndex
				let savedPosition = 0
				let wasPlaying = false
				// Hold resume fix pass: wall-clock start of
				// the audible pause, set just before the
				// pause call in the movingCurrent branch and
				// read at the resume, so the journal carries
				// the measured pause span for the move.
				let holdPausedAt: number | null = null
				if (movingCurrent) {
					try {
						wasPlaying = (await TrackPlayer.getPlaybackState()).state === State.Playing
					} catch {
						// A continuity courtesy only; the
						// reorder itself proceeds without it.
					}
					// PAUSE FIRST, THEN CAPTURE THE POSITION
					// (hold resume fix pass, 2026-12-09 - his
					// device report on the hold build: "the
					// audio drops and picks back up... it
					// doesn't pick up where it really left
					// off with the music, it's about a
					// quarter of a second behind"). The hold
					// build captured the position BEFORE the
					// pause; the engine kept playing across
					// the capture-to-pause round trips, so
					// the restore sought a point the song
					// had already played past and the resume
					// audibly rewound to the stale capture.
					// Now the pause lands first (below) and
					// the position is read off the SETTLED
					// engine: the true last-heard stop
					// point, which is what the restore
					// seeks. The pre-pause position is still
					// read here, one extra round trip, only
					// so the journal can show the gap the
					// old order would have rewound by; it is
					// never used for the seek.
					let prePausePosition = 0
					try {
						prePausePosition = await TrackPlayer.getPosition()
					} catch {
						// Journal color only; the reorder
						// proceeds without it.
					}
					// PAUSE ACROSS THE OPERATION + PUBLICATION
					// HOLD (playing drag hold pass, 2026-12-09):
					// the remove below advances the engine's
					// active item to the moved track's ORIGINAL
					// SUCCESSOR until the restore skip lands
					// after the insert. On the merged build that
					// interim item published (frame-verified:
					// Still Alright dragged up one slot, then
					// highlight, counter, and pinned bar naming
					// Dollar Weight for a beat before Still
					// Alright re-activated - even while paused)
					// and, when playing, it SOUNDED for a split
					// second before the right song. Two holds
					// span remove + insert + restore, both
					// inside this lock:
					// (1) the engine is PAUSED before the
					// remove and stays paused until the
					// restore has landed, so the interim item
					// can never sound; the restore below
					// resumes only if it was playing, at the
					// post-pause stop position captured
					// above (hold resume fix pass).
					// (2) the publication hold (./write-lock)
					// stands for the same span:
					// commitNowPlayingById publishes nothing
					// while it is up, so the store keeps the
					// moved entry as now-playing across the
					// operation and this commit's own final
					// publish is the only one; the interim
					// event is journaled there as a held
					// transient. The hold is released in the
					// finally above, still inside the lock, so
					// a track change that arrived for another
					// reason reconciles through the post-lock
					// engine sync exactly as the generation
					// guard provides.
					beginNowPlayingHold(String(dragged.id), toIndex)
					nowPlayingHeld = true
					holdPausedAt = Date.now()
					try {
						await TrackPlayer.pause()
					} catch {
						// The pause is the audio half of the
						// hold; if the engine refuses it, the
						// publication hold still stands and
						// the reorder proceeds.
					}
					try {
						savedPosition = await TrackPlayer.getPosition()
					} catch {
						// Settled position unreadable: fall
						// back to the pre-pause capture
						// rather than lose the place.
						savedPosition = prePausePosition
					}
					journalEvent(
						'queue-reorder',
						`playing-entry hold begin id=${String(dragged.id)} ${fromIndex}->${toIndex} wasPlaying=${wasPlaying} stopPosition=${savedPosition.toFixed(1)} prePausePosition=${prePausePosition.toFixed(1)}`,
					)
				}
				try {
					await TrackPlayer.remove([fromIndex])
					try {
						await TrackPlayer.add(dragged, toIndex)
					} catch (addErr) {
						// Never lose the track: if the insert
						// failed after the remove landed, put
						// the entry back at the end of the
						// engine queue; the verification below
						// publishes the engine's truth and
						// journals the divergence loudly.
						journalEvent(
							'queue-reorder',
							`engine insert FAILED ${fromIndex}->${toIndex}: ${addErr instanceof Error ? addErr.message : String(addErr)} - re-adding at end`,
						)
						await TrackPlayer.add(dragged)
					}
					journalEvent('queue-reorder', `engine remove+insert ok ${fromIndex}->${toIndex}`)
				} catch (err) {
					journalEvent(
						'queue-reorder',
						`engine remove+insert FAILED ${fromIndex}->${toIndex}: ${err instanceof Error ? err.message : String(err)}`,
					)
				}
				if (movingCurrent) {
					try {
						await TrackPlayer.skip(toIndex, savedPosition)
						// RESUME BEFORE VERIFICATION (hold
						// resume fix pass, 2026-12-09): on the
						// hold build his recording measured
						// dropouts of 190-370 ms to digital
						// silence on the slower playing-song
						// drops - the audible pause ran long
						// because the section's remaining work
						// (the read-back verification loop,
						// up to 3 re-reads at 60 ms) sat
						// inside the span before the resume
						// could be heard. The pause only has
						// to cover the engine operations:
						// remove, insert, and this restore.
						// So the moved track is first
						// CONFIRMED as the engine's active
						// item, then playback resumes
						// immediately, here, before the
						// verification below runs - the
						// verification is read-only against
						// the engine queue and needs no
						// pause. The restore itself is a
						// single skip carrying its position;
						// there is no second seek to trim.
						// The PUBLICATION hold is a separate
						// span from the audio pause: it still
						// covers the whole locked section,
						// verification included, and is
						// released in the finally, unchanged,
						// so no interim track can publish
						// while the now-audible song plays.
						let activeIndex: number | null = null
						try {
							activeIndex = (await TrackPlayer.getActiveTrackIndex()) ?? null
						} catch {
							// The confirmation is evidence for
							// the journal, not a gate: a failed
							// read never strands a playing
							// song paused.
						}
						if (activeIndex !== null && activeIndex !== toIndex) {
							journalEvent(
								'queue-reorder',
								`restore active index mismatch expected=${toIndex} actual=${activeIndex} - re-skip before resume`,
							)
							await TrackPlayer.skip(toIndex, savedPosition)
							try {
								activeIndex = (await TrackPlayer.getActiveTrackIndex()) ?? null
							} catch {
								activeIndex = null
							}
						}
						if (wasPlaying) await TrackPlayer.play()
						journalEvent(
							'queue-reorder',
							`playing entry restored at ${toIndex} position=${savedPosition.toFixed(1)} activeIndex=${activeIndex === null ? 'unknown' : activeIndex} pauseSpanMs=${holdPausedAt === null ? -1 : Date.now() - holdPausedAt}`,
						)
					} catch (err) {
						journalEvent(
							'queue-reorder',
							`playing entry restore FAILED at ${toIndex}: ${err instanceof Error ? err.message : String(err)}`,
						)
					}
				}
			}

			let queue = await TrackPlayer.getQueue()

			// Verify the read-back against the DISPLAYED order
			// (drag visual fix pass, merged 2026-12-09): the
			// expected sequence is the exact permutation the
			// drop published optimistically - the order the
			// user saw settle - compared ENTRY BY ENTRY.
			// Where the store's entry IDs are aligned with
			// the pre-drop queue, the comparison runs on
			// ENTRY identity, the read-back's entries
			// reconciled against the pre-drop ones: a bare
			// song-ID sequence cannot tell two copies of one
			// song apart, so it could certify an order whose
			// copies are swapped (the duplicate lesson in
			// Claude's positional-splice publish above).
			// Without aligned entry IDs it falls back to the
			// positional song-ID sequence. A mismatch
			// re-reads on a bounded loop (up to 3 re-reads,
			// 60ms apart) until the read-back matches or the
			// reads settle; every divergence journals BOTH
			// order signatures (expected and actual), and a
			// divergence still standing after the loop is
			// journaled as a DIVERGENCE and forces the
			// publish below to commit the engine's settled
			// order, so the display follows the engine, never
			// a phantom, and the journal says so. (The
			// previous form re-read once and committed the
			// second read either way, with no comparison of
			// it and no divergence record.)
			let readbackDiverged = false
			if (fromIndex !== toIndex && dragged) {
				const expectedEntries =
					prevEntryIds.length === prevQueue.length
						? idsAfterMove(prevEntryIds, fromIndex, toIndex)
						: null
				const expectedIds = idsAfterMove(
					prevQueue.map((t) => String(t.id)),
					fromIndex,
					toIndex,
				)
				const expectedSig = orderSignature(
					(expectedEntries ?? expectedIds).map((id) => ({ id })),
				)
				const matchesExpected = (q: Track[]) => {
					if (q.length !== prevQueue.length) return false
					if (expectedEntries) {
						const entries = reconcileQueueEntryIds(q, prevQueue, prevEntryIds)
						return entries.every((id, i) => id === expectedEntries[i])
					}
					return q.every((t, i) => String(t.id) === expectedIds[i])
				}
				const actualSig = (q: Track[]) =>
					expectedEntries
						? orderSignature(
								reconcileQueueEntryIds(q, prevQueue, prevEntryIds).map((id) => ({ id })),
							)
						: orderSignature(q)
				let rereads = 0
				while (!matchesExpected(queue) && rereads < 3) {
					journalEvent(
						'queue-reorder',
						`readback divergence reread=${rereads + 1} expected sig=${expectedSig} actual sig=${actualSig(queue)}`,
					)
					await delay(60)
					queue = await TrackPlayer.getQueue()
					rereads++
				}
				if (!matchesExpected(queue)) {
					readbackDiverged = true
					journalEvent(
						'queue-reorder',
						`readback DIVERGENCE settled expected sig=${expectedSig} actual sig=${actualSig(queue)} - publishing engine order`,
					)
				} else if (rereads > 0) {
					journalEvent(
						'queue-reorder',
						`readback converged after ${rereads} reread(s) sig=${actualSig(queue)}`,
					)
				}
			}

			// The publish index is derived from the store's
			// CURRENT anchor track, not only the one captured
			// at the start: if a track change landed mid-commit
			// (an instant commit moved the store's index to a
			// new song while the move was in flight), the
			// read-back order is indexed by THAT song, so this
			// commit can never stomp the newer publication.
			// The anchor resolves by ENTRY (follow-up pass,
			// item 7): the read-back's entry IDs are reconciled
			// against the pre-drop entries first, and the
			// anchor is the position of the store's current
			// ENTRY in that array - with duplicate songs an ID
			// lookup would anchor the first copy. The ID
			// lookup remains the fallback.
			const readbackEntryIds = reconcileQueueEntryIds(queue, prevQueue, prevEntryIds)
			const storeNow = usePlayerQueueStore.getState()
			const anchorTrack =
				(storeNow.currentIndex !== undefined
					? storeNow.queue[storeNow.currentIndex]
					: undefined) ?? currentTrack
			const anchorEntryId =
				storeNow.currentIndex !== undefined
					? storeNow.queueEntryIds[storeNow.currentIndex]
					: undefined
			const byEntry = anchorEntryId ? readbackEntryIds.indexOf(anchorEntryId) : -1
			const updatedCurrentIndex =
				byEntry !== -1
					? byEntry
					: anchorTrack
						? queue.findIndex((track) => String(track.id) === String(anchorTrack.id))
						: -1
			const publishIndex = updatedCurrentIndex !== -1 ? updatedCurrentIndex : prevIndex

			// Publish ONCE (publication pass): when the
			// read-back confirms the optimistic publication -
			// same order signature, same index - there is
			// nothing new to publish, and the commit stays
			// silent. Only a genuine disagreement publishes
			// again, as a correction carrying the engine's
			// truth. A settled ENTRY-level divergence from
			// the verification above forces that correction
			// even when the song-ID signatures agree: with
			// duplicate songs the signatures cannot see two
			// copies swapped, but the store must never carry
			// an order the engine does not hold.
			const readbackSig = orderSignature(queue)
			if (
				!readbackDiverged &&
				readbackSig === orderSignature(storeNow.queue) &&
				publishIndex === storeNow.currentIndex
			) {
				journalEvent(
					'queue-reorder',
					`verified sig=${readbackSig} currentIndex=${publishIndex} - no second publish`,
				)
			} else {
				usePlayerQueueStore.setState((state) => ({
					...state,
					queue,
					queueEntryIds: readbackEntryIds,
					currentIndex: publishIndex,
				}))
				journalEvent(
					'queue-reorder',
					`committed sig=${readbackSig} currentIndex=${publishIndex}`,
				)
			}
		} catch (err) {
			journalEvent(
				'queue-reorder',
				`aborted: ${err instanceof Error ? err.message : String(err)}`,
			)
			aborted = true
		} finally {
			if (nowPlayingHeld) {
				endNowPlayingHold()
				journalEvent('queue-reorder', 'playing-entry hold released')
			}
		}
	})
	if (aborted) {
		// The store may be holding the optimistic order with
		// no verification behind it (the read-back is the
		// throw that lands here). Reconcile against the engine
		// now that the lock is free - the sync takes the lock
		// itself, so it cannot run inside the section above.
		journalEvent('queue-reorder', 'abort: scheduling engine reconciliation')
		requestQueueReconcile()
	}
}

export default reorderQueue
