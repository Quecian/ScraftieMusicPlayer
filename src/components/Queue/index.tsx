/**
 * Copied from Jellify (https://github.com/Jellify-Music/App),
 * MIT License - see reference/jellify-queue/LICENSE. Brought in
 * 2026-12-08 when the queue was replaced with a direct port of
 * Jellify's queue at the user's direction.
 *
 * Seams translated for Scraftie's stack (the list itself -
 * their sortable drag list over LegendList, its props, and
 * its reorder wiring - WAS theirs; the drag layer is now
 * Scraftie's own, see the own-drag section below):
 * - TrackItem (react-native-nitro-player) -> Track
 *   (react-native-track-player).
 * - Their root Tamagui View took its height from their Player
 *   context (pageHeight) and rendered their QueueListHeader;
 *   Scraftie's queue sheet gives this component its space with
 *   flex, and Scraftie's own queue header (counter line,
 *   search, source chip) stays in components/queue-content.tsx
 *   above this list - so neither the height nor the header is
 *   carried over.
 * - Props added for the sheet: an optional data override (the
 *   header's search filter), a draggable switch (off while
 *   filtering, when reorder indices would address the subset),
 *   and the drag callbacks the header's live counter follows.
 * - keyExtractor: theirs is the bare track ID. Scraftie's
 *   queues can hold the same song twice (its ID is the
 *   Subsonic song ID), so the key carries an occurrence
 *   ordinal among same-ID entries - duplicates stay distinct
 *   and an entry keeps its key when others move around it.
 *
 * Own-drag pass (2026-12-08, night - ordered by DeGarrius
 * after the drag-and-art build's device verdict: the
 * long-pressed row still vanished from its slot and came
 * back on release, the floating row never painting, for the
 * THIRD construction in a row; the player half of that build
 * is fixed on device and is not touched here). The drag is
 * now owned end to end; react-native-drax is REMOVED from
 * the app (package.json, its config file, and its
 * patch-package patch are all gone).
 *
 * Why the whole library went, not just its hover: in the
 * installed drax 1.1.0, the displacement and the hover both
 * hang off the provider's measurement registry - every row
 * registers a MEASURED position, and slot detection, the
 * shift targets, the snapback, and the hover's content all
 * read that registry. That registry is the machinery behind
 * every drax-era failure on device: the ~3-row float and the
 * drop revert (measurements taken against an unsynced scroll
 * value), the mid-drag blanks and doubled rows (re-measure
 * races against auto-scroll), and the hover that never
 * painted (registry children stale under LegendList
 * recycling, in all three hover constructions tried). The
 * displacement therefore cannot be certified independent of
 * the layer that kept failing - and it does not need to be
 * kept at all: with the fixed ITEM_ROW_HEIGHT, every
 * position the drag needs is arithmetic, not measurement.
 *
 * The construction (the ItemTouchHelper mechanics, per the
 * Tempus blueprint - Android draws the dragged item itself,
 * in the same hierarchy, following the finger):
 * - Pickup: a long-press pan on the row itself
 *   (components/Queue/components/track.tsx), anywhere on the
 *   row except the remove control, at
 *   QUEUE_DRAG_LONG_PRESS_MS. The pan's worklets write the
 *   drag shared values owned here; JS crossings are runOnJS
 *   only.
 * - The floating row is OURS: an absolutely positioned
 *   Reanimated view rendered as a sibling ABOVE the list in
 *   this component's tree, pointerEvents='none', holding a
 *   passive copy of the dragged row, translated by the
 *   dragTop shared value - the slot top captured at pickup
 *   plus the finger's translation, so it follows the finger
 *   1:1. No library renders it.
 * - Displacement is OURS: the dragged entry's own cell
 *   renders invisible at full height (the placeholder), and
 *   each row's animated style shifts it one row height
 *   toward the origin when it sits between the origin and
 *   the target slot - the target slot opens live as the
 *   dragged row's center crosses slot boundaries. The list's
 *   DATA does not move during a drag, so no cell is ever
 *   reassigned mid-drag.
 * - Edge auto-scroll is OURS: while the floating row sits in
 *   the top or bottom edge band, a 16ms driver scrolls the
 *   list programmatically and re-derives the target slot
 *   from the new offset (the finger itself does not move in
 *   viewport coordinates, so the floating row stays under
 *   it while the slots pass beneath).
 * - The drop commits through the EXISTING reorder path,
 *   untouched: reorderQueue({ fromIndex, toIndex }) with its
 *   write lock, optimistic publish, and read-back
 *   verification. The drag visuals hold their displaced
 *   arrangement until that commit's first publish replaces
 *   the queue - a layout effect watching the store clears
 *   the drag state in the same commit the new order renders,
 *   so the handoff has no snap of its own (a 900ms safety
 *   clears the state even if no publish ever lands, and
 *   journals that it had to).
 *
 * What survives from the drax-era passes, deliberately:
 * - The mount behavior (queue list fix + drag and art fix
 *   passes): the list mounts at scroll 0 and scrolls to the
 *   playing track once, gated on LegendList's onReady plus a
 *   beat past the container pool's prewarm, with a 1200ms
 *   fallback - the first-second blank and the on-demand
 *   container warning were pool-ramp artifacts, and the
 *   levers that addressed them (estimatedListSize seeding
 *   the first render's scroll length, getFixedItemSize
 *   declaring the fixed row height, the full-draw window
 *   for queues up to 80 rows, the alwaysRender pin on the
 *   dragged index) are all list configuration, independent
 *   of the drag layer, and are kept exactly.
 * - The live counter contract with queue-content: drag start
 *   reports the origin index, position changes report the
 *   pending target index against the pre-drag order, and
 *   drag end fires at the drop - the same event shapes the
 *   copied list reported, now emitted by this component.
 * - Mount/unmount journal entries (a mid-drag remount would
 *   still be a discriminating fact in a diagnostics export),
 *   joined by queue-drag pickup/drop entries. The drax-era
 *   queue-probe entries are gone with the library they
 *   measured.
 *
 * Drag visual fix pass (2026-12-08, late night - his
 * verdict on the own-drag build: "it works? But it's still
 * not doing right"): the lifted row rendered DOUBLED with
 * its origin cell at pickup and around slot crossings. The
 * floating overlay is positioned by the same fixed-height
 * arithmetic as the list's slots (pickupTop = index *
 * ITEM_ROW_HEIGHT - scrollY, the overlay's origin is this
 * component's root, which the list fills), and frame
 * extraction from his recordings shows it sitting exactly
 * on the slot grid in steady travel - there is no constant
 * offset to correct. The doubling was temporal, not
 * spatial: the overlay mounts from a JS state commit while
 * the origin cell's blanking rode its animated style on
 * the UI thread, and the two painters landed in different
 * frames, the cell copy still visible a few pixels into
 * the overlay's travel. The fix blanks the dragged cell
 * through the render path as well (the dragHidden prop,
 * fed by the list's extraData - listExtraData below), so
 * the blanking and the overlay mount are one commit. The
 * order-accounting half of the pass lives in
 * player/queuing/reorder.ts.
 *
 * Merged onto the reconciled baseline 2026-12-09 (this
 * tree is DeGarrius's own, carrying the external Claude
 * session's hold fix - build stamp '2026-12-09 claude hold
 * fix'): Claude's changes in this file are PRESERVED - the
 * mount scroll seeds both scroll mirrors and scrolls by
 * offset, rows are keyed by unique queue ENTRY ID on the
 * full queue, and recycleItems is off. The dragHidden
 * render input composes with them: it keys off the
 * dragged ENTRY's ID (the same identity the keys use),
 * never a bare song ID, so with the same song queued
 * twice only the dragged copy blanks.
 */
import { useCurrentIndex, usePlayQueue, usePlayerQueueStore } from '../../stores/player/queue'
import { Track } from 'react-native-track-player'
import {
	ListRenderItemInfo,
	NativeScrollEvent,
	NativeSyntheticEvent,
	Platform,
	StyleSheet,
	useWindowDimensions,
	View,
} from 'react-native'
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import QueuedTrack, { type QueueDragApi, type QueueDragShared } from './components/track'
import {
	LegendList,
	LegendListRef,
	LegendListRenderItemProps,
} from '@legendapp/list/react-native'
import { ITEM_ROW_HEIGHT } from '../../configs/styling/dimensions'
import reorderQueue from '../../player/queuing/reorder'
import { journalEvent } from '../../services/playback-journal'

/** Drag start, reported against the pre-drag order (the header counter's live-follow contract). */
export interface QueueDragStartEvent {
	index: number
	item: Track
}

/** The pending drop slot while a drag is in flight, against the pre-drag order. */
export interface QueueDragPositionChangeEvent {
	toIndex: number | null
}

export interface QueueProps {
	/** Data override (search filter). Defaults to the store queue. */
	data?: Track[]
	/** Whether rows can be picked up. Off while filtering. */
	draggable?: boolean
	onDragStart?: (event: QueueDragStartEvent) => void
	onDragPositionChange?: (event: QueueDragPositionChangeEvent) => void
	onDragEnd?: () => void
}

export default function Queue({
	data: dataOverride,
	draggable,
	onDragStart,
	onDragPositionChange,
	onDragEnd,
}: QueueProps): React.JSX.Element {
	const { bottom } = useSafeAreaInsets()

	const { height: pageHeight, width: pageWidth } = useWindowDimensions()

	const queue = usePlayQueue()
	// Stable identity for each queue ENTRY (not just its song ID).
	// The same song can appear more than once in a queue.
	const queueEntryIds = usePlayerQueueStore((s) => s.queueEntryIds)

	const currentIndex = useCurrentIndex()

	const data = dataOverride ?? queue

	/**
	 * The DATA index of the item being dragged, or null. Set
	 * at pickup, cleared when the drop's commit publishes (or
	 * immediately, for a no-move drop); drives the floating
	 * overlay's content, the scroll lock, and the alwaysRender
	 * pin below.
	 */
	const [draggingIndex, setDraggingIndex] = useState<number | null>(null)

	const listRef = useRef<LegendListRef | null>(null)
	const scrollRef = useRef(0)
	const listHeightRef = useRef(0)
	const dataRef = useRef(data)
	const draggingRef = useRef(false)
	const pendingResetRef = useRef(false)
	const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	// The latest data and props, mirrored into refs after
	// every commit so the drag lifecycle below can keep one
	// identity for the whole mount (the rows' gestures and
	// animated styles hold it) while always reading current
	// values.
	const onDragStartRef = useRef(onDragStart)
	const onDragPositionChangeRef = useRef(onDragPositionChange)
	const onDragEndRef = useRef(onDragEnd)
	useEffect(() => {
		dataRef.current = data
		onDragStartRef.current = onDragStart
		onDragPositionChangeRef.current = onDragPositionChange
		onDragEndRef.current = onDragEnd
	})

	/**
	 * The drag shared values (see QueueDragShared in
	 * components/track.tsx for each one's contract). Created
	 * once per mount; the object identity never changes, so
	 * rows can hold it across renders.
	 */
	const scrollYSV = useSharedValue(0)
	const dragFromSV = useSharedValue(-1)
	const dragTargetSV = useSharedValue(-1)
	const dragTopSV = useSharedValue(0)
	const pickupTopSV = useSharedValue(0)
	const listHeightSV = useSharedValue(0)
	const dataLengthSV = useSharedValue(0)
	const edgePushSV = useSharedValue(0)
	const dragShared = useMemo<QueueDragShared>(
		() => ({
			scrollY: scrollYSV,
			dragFrom: dragFromSV,
			dragTarget: dragTargetSV,
			dragTop: dragTopSV,
			pickupTop: pickupTopSV,
			listHeight: listHeightSV,
			dataLength: dataLengthSV,
			edgePush: edgePushSV,
		}),
		[scrollYSV, dragFromSV, dragTargetSV, dragTopSV, pickupTopSV, listHeightSV, dataLengthSV, edgePushSV],
	)

	useEffect(() => {
		dataLengthSV.value = data.length
	}, [data.length, dataLengthSV])

	/**
	 * Clear every piece of drag state. Called for a no-move
	 * drop, by the commit-publish layout effect below, and by
	 * the safety timer if no publish ever lands.
	 */
	const resetDrag = useCallback(() => {
		pendingResetRef.current = false
		if (resetTimerRef.current) {
			clearTimeout(resetTimerRef.current)
			resetTimerRef.current = null
		}
		draggingRef.current = false
		setDraggingIndex(null)
		dragFromSV.value = -1
		dragTargetSV.value = -1
		edgePushSV.value = 0
	}, [dragFromSV, dragTargetSV, edgePushSV])

	/**
	 * The drop-commit handoff: the reorder commit's first
	 * publish (its optimistic publication) replaces the store
	 * queue, and this layout effect clears the drag state in
	 * the same commit the new order renders - the rows'
	 * animated styles read the cleared values pre-paint, so
	 * the displaced arrangement the finger left is replaced
	 * by the identical committed arrangement with no visible
	 * snap. Any queue replacement while a reset is pending
	 * counts (the commit's verify or an abort's
	 * reconciliation both publish the engine's truth, which
	 * is the order the visuals should then show).
	 */
	const prevQueueRef = useRef(queue)
	useLayoutEffect(() => {
		const prev = prevQueueRef.current
		prevQueueRef.current = queue
		if (pendingResetRef.current && queue !== prev) resetDrag()
	}, [queue, resetDrag])

	const handlePickup = useCallback((index: number) => {
		journalEvent('queue-drag', `pickup index=${index}`)
		draggingRef.current = true
		setDraggingIndex(index)
		const item = dataRef.current[index]
		if (item) onDragStartRef.current?.({ index, item })
	}, [])

	const handleSlotChange = useCallback((toIndex: number) => {
		onDragPositionChangeRef.current?.({ toIndex })
	}, [])

	const handleDrop = useCallback(
		(from: number, to: number) => {
			journalEvent('queue-drag', `drop from=${from} to=${to}`)
			onDragEndRef.current?.()
			if (from === to) {
				resetDrag()
				return
			}
			// Hold the displaced arrangement until the commit
			// publishes (see the layout effect above); the
			// safety timer bounds the hold if the commit's
			// chain ever fails to publish at all.
			pendingResetRef.current = true
			resetTimerRef.current = setTimeout(() => {
				if (pendingResetRef.current) {
					journalEvent('queue-drag', 'reset forced - no publish within 900ms of the drop')
					resetDrag()
				}
			}, 900)
			void reorderQueue({ fromIndex: from, toIndex: to })
		},
		[resetDrag],
	)

	const dragApi = useMemo<QueueDragApi>(
		() => ({
			shared: dragShared,
			onPickup: handlePickup,
			onSlotChange: handleSlotChange,
			onDrop: handleDrop,
		}),
		[dragShared, handlePickup, handleSlotChange, handleDrop],
	)

	/**
	 * Edge auto-scroll driver (own-drag pass): while a drag
	 * is live and the row's pan reports the floating row in
	 * an edge band (edgePush), scroll the list a step per
	 * tick and re-derive the target slot from the new
	 * offset. The floating row's viewport position is the
	 * finger's and does not change here - the slots pass
	 * beneath it, which is exactly the ItemTouchHelper feel.
	 */
	useEffect(() => {
		if (draggingIndex === null) return
		const id = setInterval(() => {
			const push = edgePushSV.value
			if (push === 0) return
			const len = dataRef.current.length
			if (len === 0) return
			const maxOffset = Math.max(0, len * ITEM_ROW_HEIGHT + bottom - listHeightRef.current)
			const next = Math.min(maxOffset, Math.max(0, scrollRef.current + push * 9))
			if (next === scrollRef.current) return
			scrollRef.current = next
			scrollYSV.value = next
			void listRef.current?.scrollToOffset({ offset: next, animated: false })
			const center = dragTopSV.value + next + ITEM_ROW_HEIGHT / 2
			let t = Math.floor(center / ITEM_ROW_HEIGHT)
			if (t < 0) t = 0
			if (t > len - 1) t = len - 1
			if (t !== dragTargetSV.value) {
				dragTargetSV.value = t
				onDragPositionChangeRef.current?.({ toIndex: t })
			}
		}, 16)
		return () => clearInterval(id)
	}, [draggingIndex, bottom, edgePushSV, scrollYSV, dragTopSV, dragTargetSV])

	/**
	 * Mount at scroll 0, then bring the playing track into
	 * view once. Runs again on the sheet-settle remount,
	 * which is the desired behavior: each open lands on the
	 * playing track.
	 *
	 * WHEN it scrolls (drag and art fix pass, 2026-12-08):
	 * the scroll used to fire one frame after mount, but
	 * @legendapp/list's full-draw prewarm is still widening
	 * the draw window and growing the container pool at that
	 * point, so the jump landed mid-ramp and forced on-demand
	 * containers in the visible window - the filmed
	 * first-second blank and doubled rows, and the on-demand
	 * warning in logcat. The scroll now waits for the list's
	 * own onReady (layout and initial placement complete)
	 * plus a beat past the prewarm's constants (100ms delay +
	 * 16ms widen steps), with a mount-timer fallback if
	 * onReady never fires. A pickup in progress defers it
	 * (own-drag pass): the scroll would yank the list out
	 * from under the finger, so it retries on the fallback
	 * timer instead of landing mid-drag.
	 */
	const scrolledOnMountRef = useRef(false)
	const scrollToPlayingOnMount = useCallback(() => {
		if (dataOverride !== undefined || scrolledOnMountRef.current) return
		if (draggingRef.current) return
		scrolledOnMountRef.current = true
		const state = usePlayerQueueStore.getState()
		const idx = state.currentIndex ?? -1
		const len = state.queue.length
		if (idx <= 0 || idx >= len) return
		// This list's drag geometry is expressed in content coordinates:
		// index * ITEM_ROW_HEIGHT. Seed BOTH JS and UI-thread scroll
		// mirrors before issuing the programmatic scroll. Relying only
		// on a later onScroll event leaves a window where the list is
		// already scrolled to the playing row but drag math still
		// believes it is at offset zero; a drop in that window moves
		// a different row than the one under the finger.
		const maxOffset = Math.max(
			0,
			len * ITEM_ROW_HEIGHT + bottom - listHeightRef.current,
		)
		const offset = Math.min(idx * ITEM_ROW_HEIGHT, maxOffset)
		scrollRef.current = offset
		scrollYSV.value = offset
		try {
			listRef.current?.scrollToOffset({ offset, animated: false })
		} catch {
			// List not laid out yet; fall back to the known top-of-list
			// coordinate so the drag math never assumes a scroll that
			// the list did not actually perform.
			scrollRef.current = 0
			scrollYSV.value = 0
		}
	}, [dataOverride, bottom, scrollYSV])
	const handleListReady = useCallback(() => {
		const t = setTimeout(scrollToPlayingOnMount, 300)
		return () => clearTimeout(t)
	}, [scrollToPlayingOnMount])
	useEffect(() => {
		const t = setTimeout(scrollToPlayingOnMount, 1200)
		return () => clearTimeout(t)
	}, [scrollToPlayingOnMount])

	/**
	 * Journal mount/unmount (visual fix pass, 2026-12-08).
	 * Together with the queue-drag entries, this
	 * discriminates a mid-drag remount from a rendering
	 * failure in the next diagnostics export. Fire-and-forget
	 * AsyncStorage writes; nothing here can re-render.
	 */
	useEffect(() => {
		journalEvent('queue-mount', `items=${data.length}`)
		return () => {
			journalEvent('queue-unmount', '')
		}
		// Mount-only on purpose.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	const keyExtractor = (item: Track, index: number) => {
		// On the full queue, key by the unique ENTRY ID. Song IDs
		// are not entry identities: the same song may be queued twice.
		if (dataOverride === undefined && queueEntryIds[index]) {
			return queueEntryIds[index]
		}
		// Filtered rows are not draggable and may not map 1:1 to the
		// store's positions, so retain occurrence-based keys there.
		let occurrence = 0
		for (let i = 0; i < index; i++) {
			if (String(data[i].id) === String(item.id)) occurrence++
		}
		return `${item.id}#${occurrence}`
	}

	const handleScroll = useCallback(
		(e: NativeSyntheticEvent<NativeScrollEvent>) => {
			const y = e.nativeEvent.contentOffset.y
			scrollRef.current = y
			scrollYSV.value = y
		},
		[scrollYSV],
	)

	const dragEnabled = draggable !== false

	// LegendList's render info carries item + index (all the
	// row reads); the row receives it in the ListRenderItemInfo
	// shape it has always consumed.
	const asRowInfo = (info: LegendListRenderItemProps<Track>): ListRenderItemInfo<Track> =>
		info as unknown as ListRenderItemInfo<Track>

	/**
	 * The list's extraData (drag visual fix pass, 2026-12-08;
	 * merged 2026-12-09): carries the drag state next to the
	 * playing index. LegendList feeds extraData into every
	 * item's render inputs, so a change re-renders the
	 * visible cells - the pickup commit (setDraggingIndex)
	 * therefore re-renders the dragged cell WITH its
	 * dragHidden blanking in the same commit that mounts
	 * the floating overlay below, and the drop-commit clear
	 * unblanks it the same way. Before this, extraData
	 * carried only the playing index and the dragged cell's
	 * blanking rode solely on its animated style's
	 * UI-thread schedule, which on device landed in a
	 * different frame than the overlay's mount - the
	 * doubled lifted row.
	 */
	const listExtraData = useMemo(
		() => ({ currentIndex, draggingIndex }),
		[currentIndex, draggingIndex],
	)

	/**
	 * The dragged ENTRY's identity, for the dragHidden
	 * render input below (merged pass, 2026-12-09): keyed
	 * off the unique queue entry ID - the same identity
	 * keyExtractor uses on the full queue - never a bare
	 * song ID, so when the same song is queued twice only
	 * the dragged copy blanks. Falls back to the bare index
	 * when no aligned entry ID is on hand (filtered data is
	 * never draggable, so the fallback is inert there).
	 */
	const draggedEntryId =
		draggingIndex !== null && dataOverride === undefined
			? queueEntryIds[draggingIndex]
			: undefined

	const renderItem = (info: LegendListRenderItemProps<Track>) => {
		const row = asRowInfo(info)
		const rowEntryId = dataOverride === undefined ? queueEntryIds[row.index] : undefined
		const dragHidden =
			draggedEntryId !== undefined
				? rowEntryId === draggedEntryId
				: draggingIndex !== null && row.index === draggingIndex
		return (
			<QueuedTrack
				item={row.item}
				index={row.index}
				drag={dragEnabled ? dragApi : undefined}
				dragHidden={dragHidden}
			/>
		)
	}

	/**
	 * Queue list fix pass (2026-12-08, night): the REAL row
	 * height is exactly ITEM_ROW_HEIGHT (70) - the row's outer
	 * View fixes its height at ITEM_ROW_HEIGHT with
	 * paddingVertical 3 and no margins, there is no separator
	 * component, and the tallest content (46dp artwork, text
	 * block ~40dp) fits inside the 64dp card the padding
	 * leaves, so nothing stretches the row past 70. Declaring
	 * the fixed size (the library's own prop for fixed-size
	 * items) seeds every index's size without measurement:
	 * positions and total size are exact from the first pass,
	 * and a region's containers are positioned in the same
	 * pass that allocates them. estimatedItemSize stays as
	 * the documented real height; with fixed sizes declared
	 * it no longer feeds the layout math at all. Full
	 * arithmetic: IMPLEMENTATION_NOTES, queue list fix pass.
	 */
	const getFixedItemSize = () => ITEM_ROW_HEIGHT

	/**
	 * For queues up to FULL_DRAW_MAX_ITEMS rows, the draw
	 * distance covers the WHOLE content (visual fix pass,
	 * 2026-12-08). LegendList only reassigns (recycles) a
	 * cell when its item leaves the draw window; with the
	 * window covering everything, no cell is reassigned
	 * during a drag, so the dragged entry's placeholder cell
	 * keeps its identity for the whole drag. Longer queues
	 * keep the platform behavior (and the alwaysRender pin
	 * below).
	 */
	const FULL_DRAW_MAX_ITEMS = 80
	const drawDistance =
		data.length <= FULL_DRAW_MAX_ITEMS
			? data.length * ITEM_ROW_HEIGHT
			: Platform.OS === 'android'
				? undefined
				: pageHeight

	/**
	 * The floating dragged row (own-drag pass): an Animated
	 * view in THIS component's tree, above the list, holding
	 * a passive copy of the dragged row and translated by
	 * dragTop. It renders only while a drag is live (or held
	 * for the drop's commit), and it is the ONLY rendering of
	 * the dragged row - the list cell underneath it is the
	 * invisible placeholder.
	 */
	const overlayStyle = useAnimatedStyle(() => ({
		transform: [{ translateY: dragTopSV.value }],
	}))
	const draggedItem = draggingIndex !== null ? data[draggingIndex] : undefined

	return (
		<View
			collapsable={false}
			style={{ flex: 1 }}
			onLayout={(e) => {
				const h = e.nativeEvent.layout.height
				listHeightRef.current = h
				listHeightSV.value = h
			}}>
			<LegendList
				ref={listRef}
				contentInsetAdjustmentBehavior={'scrollableAxes'}
				contentContainerStyle={{
					paddingBottom: bottom,
				}}
				extraData={listExtraData}
				data={data}
				keyExtractor={keyExtractor}
				renderItem={renderItem}
				onScroll={handleScroll}
				onReady={handleListReady}
				scrollEnabled={draggingIndex === null}
				alwaysRender={draggingIndex != null ? { indices: [draggingIndex] } : undefined}
				estimatedItemSize={ITEM_ROW_HEIGHT}
				estimatedListSize={{ width: pageWidth, height: pageHeight }}
				getFixedItemSize={getFixedItemSize}
				drawDistance={drawDistance}
				// Do not recycle row instances: each row owns live gesture
				// worklets that capture its data index. Recycling a cell
				// during a scroll/drag can rebind its props while the native
				// gesture is still active, separating the finger's row from
				// the captured index. The queue is small enough for the
				// existing draw-distance policy; stable entry keys preserve
				// identity across a committed reorder.
				recycleItems={false}
				nestedScrollEnabled
			/>
			{draggedItem ? (
				<Animated.View pointerEvents='none' style={[styles.dragOverlay, overlayStyle]}>
					<QueuedTrack item={draggedItem} index={draggingIndex ?? 0} passive />
				</Animated.View>
			) : null}
		</View>
	)
}

const styles = StyleSheet.create({
	// The floating dragged row's frame: pinned to the list
	// viewport's top, translated by the drag's shared value.
	// Elevation lifts it over the list on Android; it is the
	// last sibling in the root, so it paints above the list
	// on both platforms.
	dragOverlay: {
		position: 'absolute',
		top: 0,
		left: 0,
		right: 0,
		height: ITEM_ROW_HEIGHT,
		zIndex: 20,
		elevation: 20,
	},
})
