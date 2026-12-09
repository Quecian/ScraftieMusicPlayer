/**
 * Copied from Jellify (https://github.com/Jellify-Music/App),
 * MIT License - see reference/jellify-queue/LICENSE. Brought in
 * 2026-12-08 when the queue was replaced with a direct port of
 * Jellify's queue at the user's direction.
 *
 * Seams translated for Scraftie's stack (the structure -
 * tap-to-skip row body, remove icon, drag handle, each with
 * their gesture wiring - is theirs; the handle's placement
 * moved to the right edge at his 2026-12-08 ruling, see the
 * render below):
 * - Tamagui (XStack, their Icon and global Track components)
 *   -> plain React Native views styled with Scraftie's theme
 *   tokens, lucide icons, and Scraftie's queue row content
 *   (artwork, title, artist, duration, downloaded marker)
 *   inside their row structure.
 * - Their Jellyfin DTO mapper (getTrackDto) has no equivalent
 *   here: the react-native-track-player Track IS the row
 *   model, so the item renders directly.
 * - The playing song's highlight is Scraftie's glass bevel
 *   (theme tokens glassBevelLight/glassBevelDark), painted on
 *   the row itself so it travels with the row during a drag;
 *   the row's current state is read through their
 *   useCurrentTrackId hook, exactly the cheap ID-only
 *   subscription that hook exists for.
 * - Every row paints an opaque background (theirs paint their
 *   'background' token; ours paint the theme's opaque sheet
 *   background on the item footprint and backgroundRaised on
 *   the card), so the dragged snapshot has nothing beneath it
 *   to bleed through.
 *
 * Own-drag pass (2026-12-08, night - the dragged row NEVER
 * painted on device across three react-native-drax
 * constructions; DeGarrius ordered the drag owned end to
 * end): the drag wiring in this file is now Scraftie's own.
 * A row that can be dragged carries:
 * - A pan gesture (Gesture.Pan, activateAfterLongPress at
 *   QUEUE_DRAG_LONG_PRESS_MS) on the row body and a second
 *   instance on the grip strip - press-and-hold ANYWHERE on
 *   the row picks it up (his Tempus ruling, 2026-12-08
 *   21:12), except the remove control, which never starts a
 *   drag. The pan's callbacks run as worklets: they write
 *   the drag shared values (owned by components/Queue) and
 *   cross to JS only through runOnJS - no plain helper is
 *   called from a worklet (the standing rule from the
 *   seekbar crash root cause).
 * - A displacement animated style on the row's root: while
 *   a drag is live, the dragged row's own cell renders
 *   invisible (it holds its slot as an empty placeholder of
 *   the same height - the floating copy the finger follows
 *   is rendered by components/Queue above the list), and
 *   the rows between the origin and the target slot shift
 *   by one row height toward the origin, opening the target
 *   slot live. All of it is arithmetic on the fixed
 *   ITEM_ROW_HEIGHT - nothing is measured.
 * - `passive` renders the same row with no gestures and no
 *   animated root: that is the instance components/Queue
 *   floats over the list during a drag.
 * The grip at the right edge is decoration (his ruling,
 * 21:12): it carries a pan instance like the body (a hold
 * that starts on it still picks the row up), but it is not
 * a required target - the whole row is the target.
 *
 * Drag visual fix pass (2026-12-08, late night; merged
 * onto the reconciled baseline 2026-12-09): the dragged
 * cell ALSO blanks through the render path - the
 * `dragHidden` prop, driven by the same draggingIndex
 * state in components/Queue that mounts the floating copy,
 * so the cell's blanking and the overlay's first paint are
 * the same React commit. The displacement style's opacity
 * 0 remains as the second layer. See the prop's doc and
 * IMPLEMENTATION_NOTES.md for the frame evidence. The
 * external Claude session's success-flag tap contract in
 * this file (a press held past the tap window fails the
 * tap and may no longer skip or remove; only a succeeded
 * tap acts) is preserved exactly by the merge.
 */
import { skip } from '../../../player/controls'
import { removeItemFromQueue } from '../../../player/queuing'
import { JSX, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector, useTapGesture } from 'react-native-gesture-handler'
import { Track } from 'react-native-track-player'
import { Image as ExpoImage } from 'expo-image'
import { CircleMinus, GripVertical } from 'lucide-react-native'
import { TapHandlerData } from 'react-native-gesture-handler/lib/typescript/v3/hooks/gestures/tap/TapTypes'
import { GestureEndEvent } from 'react-native-gesture-handler/lib/typescript/v3/types'
import Animated, {
	useAnimatedStyle,
	withTiming,
	type SharedValue,
} from 'react-native-reanimated'
import { runOnJS } from 'react-native-worklets'
import { useCurrentTrackId, usePlayerQueueStore } from '../../../stores/player/queue'
import { ITEM_ROW_HEIGHT, QUEUE_DRAG_LONG_PRESS_MS } from '../../../configs/styling/dimensions'
import type { ThemePalette } from '@/constants/theme'
import { useTheme } from '@/hooks/use-theme'
import { formatDuration } from '@/lib/subsonic'
import { useDownloads } from '@/store/use-downloads'

/**
 * The drag's shared values, created and owned by
 * components/Queue and read/written by the row gestures and
 * animated styles here. All positions are computed from the
 * fixed ITEM_ROW_HEIGHT; nothing is measured.
 */
export interface QueueDragShared {
	/** The list's current scroll offset (written by the list's onScroll and by the auto-scroll driver). */
	scrollY: SharedValue<number>
	/** Data index of the dragged entry, or -1 when no drag is live. */
	dragFrom: SharedValue<number>
	/** Data index the dragged entry would land at if dropped now. */
	dragTarget: SharedValue<number>
	/** The floating row's top edge, in list-viewport coordinates. */
	dragTop: SharedValue<number>
	/** The dragged slot's top edge (viewport coordinates) captured at pickup; updates add the finger's translation to it. */
	pickupTop: SharedValue<number>
	/** The list viewport's height (edge auto-scroll thresholds). */
	listHeight: SharedValue<number>
	/** The queue length (target clamping). */
	dataLength: SharedValue<number>
	/** Edge auto-scroll push: -1 at the top edge, +1 at the bottom, 0 elsewhere. */
	edgePush: SharedValue<number>
}

/** JS-thread drag lifecycle, implemented by components/Queue. */
export interface QueueDragApi {
	shared: QueueDragShared
	onPickup: (index: number) => void
	onSlotChange: (toIndex: number) => void
	onDrop: (fromIndex: number, toIndex: number) => void
}

interface QueuedTrackProps {
	item: Track
	index: number
	/** Present on rows of the reorderable (unfiltered) queue. */
	drag?: QueueDragApi
	/**
	 * This row is the one being dragged (drag visual fix pass,
	 * 2026-12-08): render the cell at plain-style opacity 0, so
	 * the cell blanks in the SAME React commit that mounts the
	 * floating copy (components/Queue sets both from the same
	 * draggingIndex state). The displacement animated style
	 * below also returns opacity 0 for the dragged cell, but
	 * it applies on the UI thread on its own schedule; on
	 * device the two painters landed in different frames at
	 * pickup and at slot crossings, and the lifted row read as
	 * DOUBLED with its origin cell, offset by the finger's
	 * first movement. Blanking through the render path as well
	 * closes that window by construction: the overlay's first
	 * paint and the cell's blanking are one commit.
	 */
	dragHidden?: boolean
	/** Render with no gestures and no animated root: the floating copy during a drag. */
	passive?: boolean
}

/**
 * A queue-row-sized version of a track's artwork URL: the
 * Subsonic getCoverArt URLs this app builds carry a size
 * parameter (600, for the player); rows rewrite it to 150.
 * Navidrome serves (and caches) the smaller rendition; a URL
 * without a size parameter is used as-is.
 */
function thumbArtworkUrl(url: string): string {
	return url.replace(/([?&]size=)\d+/, (_m, p1: string) => `${p1}150`)
}

export default function QueuedTrack({
	item,
	index,
	drag,
	dragHidden,
	passive,
}: QueuedTrackProps): JSX.Element | undefined {
	const theme = useTheme()
	const styles = useMemo(() => createStyles(theme), [theme])

	const { queue } = usePlayerQueueStore()

	const queueIndex = queue.findIndex((queueItem) => String(queueItem.id) === String(item.id))

	const currentTrackId = useCurrentTrackId()
	const isCurrent = currentTrackId !== undefined && String(currentTrackId) === String(item.id)

	const downloaded = useDownloads((s) => !!s.entries[String(item.id)])

	const onTrackPress = (event: GestureEndEvent<TapHandlerData>, success?: boolean) => {
		'worklet'
		// A press held past the tap window FAILS the tap but still
		// finalizes it; only a tap that succeeded may act.
		if (success === false || event.canceled || queueIndex < 0) return
		runOnJS(skip)(queueIndex)
	}

	const onRemoveIconPress = (event: GestureEndEvent<TapHandlerData>, success?: boolean) => {
		'worklet'
		// A press held past the tap window FAILS the tap but still
		// finalizes it; only a tap that succeeded may act.
		if (success === false || event.canceled || queueIndex < 0) return
		runOnJS(removeItemFromQueue)(queueIndex)
	}

	// Both taps carry the drag pickup's own threshold as
	// their max duration (his Tempus ruling, 2026-12-08:
	// press-and-hold anywhere on the row rearranges). A
	// press released sooner is a tap - it plays, or removes;
	// a press held to the pickup threshold has already
	// failed as a tap, so a drag can never also skip or
	// remove on release, and a tap on the remove control
	// can never start a drag (it resolves, or fails, before
	// the threshold is reached).
	const trackPressGesture = useTapGesture({
		maxDuration: QUEUE_DRAG_LONG_PRESS_MS,
		onFinalize: onTrackPress,
	})

	const removeIconPressGesture = useTapGesture({
		maxDuration: QUEUE_DRAG_LONG_PRESS_MS,
		onFinalize: onRemoveIconPress,
	})

	/**
	 * Displacement (own-drag pass): while a drag is live,
	 * this row's root shifts out of the dragged entry's way.
	 * The dragged entry's own cell goes invisible - it holds
	 * its slot at full height while the floating copy (the
	 * Queue's overlay) rides the finger. Rows between the
	 * origin and the target shift one row height toward the
	 * origin, opening the target slot where the drop will
	 * land. The resting state (no drag) returns plain zeros
	 * with no animation attached, so the drop's commit -
	 * which swaps the data to the order the displacement was
	 * already showing - lands without a slide of its own.
	 */
	const displacementStyle = useAnimatedStyle(() => {
		if (!drag) return { opacity: 1, transform: [{ translateY: 0 }] }
		const from = drag.shared.dragFrom.value
		if (from < 0) return { opacity: 1, transform: [{ translateY: 0 }] }
		if (index === from) return { opacity: 0, transform: [{ translateY: 0 }] }
		const target = drag.shared.dragTarget.value
		let shift = 0
		if (from < index && index <= target) shift = -ITEM_ROW_HEIGHT
		else if (target <= index && index < from) shift = ITEM_ROW_HEIGHT
		return {
			opacity: 1,
			transform: [{ translateY: shift === 0 ? 0 : withTiming(shift, { duration: 180 }) }],
		}
	})

	/**
	 * The pickup pan (own-drag pass): one factory, two
	 * instances per draggable row (body and grip strip - a
	 * gesture instance serves one detector, so each zone
	 * gets its own). The callbacks are worklets by the
	 * GestureDetector contract; everything they touch is a
	 * shared-value write, inline arithmetic, or a runOnJS
	 * crossing to the Queue's JS lifecycle - no plain JS
	 * helper is called from inside them (the standing rule
	 * from the seekbar crash).
	 */
	const makeDragPan = (api: QueueDragApi) => {
		const s = api.shared
		return Gesture.Pan()
			.activateAfterLongPress(QUEUE_DRAG_LONG_PRESS_MS)
			.onStart(() => {
				s.dragFrom.value = index
				s.dragTarget.value = index
				s.pickupTop.value = index * ITEM_ROW_HEIGHT - s.scrollY.value
				s.dragTop.value = s.pickupTop.value
				runOnJS(api.onPickup)(index)
			})
			.onUpdate((e) => {
				// The floating row follows the finger 1:1 from
				// the slot it was picked up from.
				s.dragTop.value = s.pickupTop.value + e.translationY
				// The target slot is the one holding the dragged
				// row's center (ItemTouchHelper's rule: a slot
				// is crossed when the dragged item's center
				// crosses the neighbor's center).
				const center = s.dragTop.value + s.scrollY.value + ITEM_ROW_HEIGHT / 2
				let t = Math.floor(center / ITEM_ROW_HEIGHT)
				if (t < 0) t = 0
				const maxIndex = s.dataLength.value - 1
				if (t > maxIndex) t = maxIndex
				if (t !== s.dragTarget.value) {
					s.dragTarget.value = t
					runOnJS(api.onSlotChange)(t)
				}
				// Edge auto-scroll push for the Queue's driver:
				// the row's top within the edge bands.
				const top = s.dragTop.value
				const h = s.listHeight.value
				s.edgePush.value = top < 64 ? -1 : top + ITEM_ROW_HEIGHT > h - 64 ? 1 : 0
			})
			.onFinalize((_e, success) => {
				const from = s.dragFrom.value
				if (from < 0) return
				// A cancelled drag (system gesture, sheet
				// arbitration) drops back at its origin.
				const to = success ? s.dragTarget.value : from
				s.edgePush.value = 0
				runOnJS(api.onDrop)(from, to)
			})
	}

	const artworkSource = item.artwork ? { uri: thumbArtworkUrl(item.artwork) } : null

	const mainContent = (
		<View style={styles.main} collapsable={false}>
			{artworkSource ? (
				<ExpoImage
					source={artworkSource}
					style={styles.thumb}
					cachePolicy='memory-disk'
					recyclingKey={`${String(item.id)}@${index}`}
					transition={0}
					contentFit='cover'
				/>
			) : (
				<View style={[styles.thumb, styles.thumbPlaceholder]} />
			)}
			<View style={styles.text}>
				<View style={styles.titleLine}>
					<Text style={[styles.title, isCurrent && styles.titleCurrent]} numberOfLines={1}>
						{item.title ?? 'Unknown title'}
					</Text>
					{(item as Track & { explicit?: boolean }).explicit ? (
						<View style={styles.eBadge}>
							<Text style={styles.eBadgeText}>E</Text>
						</View>
					) : null}
				</View>
				<Text style={styles.artist} numberOfLines={1}>
					{item.artist ?? ''}
					{downloaded ? ' · Downloaded' : ''}
				</Text>
			</View>
			<Text style={styles.duration}>{formatDuration(item.duration)}</Text>
		</View>
	)

	const removeContent = (
		<View style={styles.remove} collapsable={false}>
			<CircleMinus size={22} color={theme.danger} />
		</View>
	)

	// The grip at the RIGHT edge of the row (his ruling,
	// 2026-12-08 21:09: Tempus and both reference recordings
	// put it there; the copied Jellify queue had it at the
	// left) - and it is DECORATION (his ruling, 21:12):
	// pickup is press-and-hold anywhere on the row, so this
	// is the affordance, not the target.
	const handleContent = (
		<View style={styles.handle}>
			<GripVertical size={20} color={isCurrent ? theme.amber : theme.textFaint} />
		</View>
	)

	// The glass bevel: light caught on the top/left edges,
	// shade on the bottom/right, over the outer ring
	// (cardCurrent's border). An overlay ON the row, so the
	// highlight travels with the row when the playing song
	// is dragged.
	const bevel = isCurrent ? <View pointerEvents='none' style={styles.bevelOverlay} /> : null

	if (passive) {
		// The floating copy (own-drag pass): the same row,
		// no gestures, no animated root. The Queue positions
		// it over the list and it rides the finger.
		return (
			<View style={styles.item}>
				<View style={[styles.card, isCurrent && styles.cardCurrent]}>
					{mainContent}
					{removeContent}
					{handleContent}
					{bevel}
				</View>
			</View>
		)
	}

	if (drag) {
		const panMain = makeDragPan(drag)
		const panHandle = makeDragPan(drag)
		return (
			<Animated.View
				style={[styles.item, dragHidden ? styles.itemDragHidden : null, displacementStyle]}>
				<View style={[styles.card, isCurrent && styles.cardCurrent]}>
					{/* The pan is the ANCESTOR detector; the tap
					    detector nests inside it. The two never
					    need to arbitrate: the tap fails itself at
					    the pickup threshold (its maxDuration),
					    and the pan activates at that same
					    threshold, so a press is a tap OR a
					    pickup, never both - the same contract
					    the taps held against the old library
					    pan. */}
					<GestureDetector gesture={panMain}>
						<View style={styles.panWrap}>
							<GestureDetector gesture={trackPressGesture}>{mainContent}</GestureDetector>
						</View>
					</GestureDetector>

					<GestureDetector gesture={removeIconPressGesture}>{removeContent}</GestureDetector>

					<GestureDetector gesture={panHandle}>{handleContent}</GestureDetector>

					{bevel}
				</View>
			</Animated.View>
		)
	}

	return (
		<View style={styles.item}>
			<View style={[styles.card, isCurrent && styles.cardCurrent]}>
				<GestureDetector gesture={trackPressGesture}>{mainContent}</GestureDetector>

				<GestureDetector gesture={removeIconPressGesture}>{removeContent}</GestureDetector>

				{handleContent}

				{bevel}
			</View>
		</View>
	)
}

const createStyles = (t: ThemePalette) =>
	StyleSheet.create({
		// The item footprint: exactly ITEM_ROW_HEIGHT, painted
		// with the sheet's opaque background so the whole cell -
		// not just the card - is solid in the dragged snapshot.
		item: {
			height: ITEM_ROW_HEIGHT,
			paddingHorizontal: 12,
			paddingVertical: 3,
			backgroundColor: t.background,
		},
		card: {
			flex: 1,
			flexDirection: 'row',
			alignItems: 'center',
			paddingHorizontal: 8,
			borderRadius: 12,
			backgroundColor: t.backgroundRaised,
			position: 'relative',
			// Every card carries the bevel ring's width
			// (transparent when not current) so the current
			// row's highlight never shifts its layout.
			borderWidth: 1.5,
			borderColor: 'transparent',
		},
		cardCurrent: { borderColor: t.glassBevelDark },
		bevelOverlay: {
			position: 'absolute',
			top: 0,
			left: 0,
			right: 0,
			bottom: 0,
			borderRadius: 12,
			borderTopWidth: 1,
			borderLeftWidth: 1,
			borderBottomWidth: 1,
			borderRightWidth: 1,
			borderTopColor: t.glassBevelLight,
			borderLeftColor: t.glassBevelLight,
			borderBottomColor: t.glassBevelDark,
			borderRightColor: t.glassBevelDark,
		},
		// The grip's visual strip (drag and art fix pass,
		// 2026-12-08): full card height with the icon centered
		// in it, ~40dp wide. It began that pass as an enlarged
		// touch target for his "sometimes its difficult to
		// grasp" report; his Tempus ruling (21:12) then made
		// the whole row the pickup surface and this pure
		// affordance, so the generous strip stays as the
		// visual promise of the hold, not the target.
		handle: {
			display: 'flex',
			flexShrink: 1,
			alignSelf: 'stretch',
			justifyContent: 'center',
			paddingHorizontal: 10,
		},
		// The dragged cell's render-path blanking (drag visual
		// fix pass): a plain style, applied ahead of the
		// displacement animated style, so the cell is invisible
		// from the pickup commit onward even before the
		// animated style's UI-thread mapper applies its own
		// opacity 0. The cell keeps its full height - the slot
		// holds as an empty placeholder.
		itemDragHidden: { opacity: 0 },
		// The drag pan's hit area on the row body (own-drag
		// pass): wraps the tap's view so the pan - the
		// ancestor detector - covers exactly the body's zone.
		// The remove control sits outside it and can never
		// start a drag.
		panWrap: { flex: 1, flexDirection: 'row' },
		main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
		thumb: { width: 46, height: 46, borderRadius: 7, backgroundColor: t.backgroundElement },
		thumbPlaceholder: { backgroundColor: t.backgroundSelected },
		text: { flex: 1 },
		titleLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
		title: { color: t.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
		titleCurrent: { color: t.amber },
		eBadge: {
			backgroundColor: t.textSecondary,
			borderRadius: 3,
			paddingHorizontal: 4,
			paddingVertical: 1,
		},
		eBadgeText: { color: t.onAccent, fontSize: 9, fontWeight: '800' },
		artist: { color: t.textSecondary, fontSize: 13, marginTop: 2 },
		duration: { color: t.textSecondary, fontSize: 13, marginLeft: 8 },
		remove: { padding: 6, marginLeft: 2, flexShrink: 1 },
	})
