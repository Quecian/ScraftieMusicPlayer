/**
 * Shared player types. QueueOrderMutation is the mutation
 * shape Jellify's queuing module consumes (copied with the
 * queue port, 2026-12-08 - see src/player/queuing/reorder.ts).
 */
export interface QueueOrderMutation {
	fromIndex: number
	toIndex: number
}
