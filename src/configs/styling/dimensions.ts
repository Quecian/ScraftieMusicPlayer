/**
 * Shared layout dimensions. ITEM_ROW_HEIGHT plays the role it
 * plays in Jellify's configs/styling/dimensions (the queue
 * list's uniform row height, used as the list's estimated item
 * size and initial scroll offset); the VALUE is Scraftie's -
 * it matches the queue row footprint this app has always used
 * (46dp artwork + vertical padding, plus the row's spacing).
 */
export const ITEM_ROW_HEIGHT = 70

/**
 * How long a press must hold before a queue drag picks up
 * (his Tempus ruling, 2026-12-08 21:12: press-and-hold
 * anywhere on the row rearranges; the long-press threshold
 * is what separates a pickup from a tap or a scroll).
 * Consumed by the queue row's drag pan (its
 * activateAfterLongPress) and by the row's tap gestures
 * (their maxDuration), so the two can never drift apart: a
 * press held long enough to pick up a drag has already
 * failed as a tap. This constant lived in
 * configs/styling/drax.ts until the own-drag pass
 * (2026-12-08) removed react-native-drax from the queue
 * entirely; it moved here, next to the row height the drag
 * math is built on.
 */
export const QUEUE_DRAG_LONG_PRESS_MS = 120
