# Jellify queue — adaptation reference

Copied 2026-12-08 at DeGarrius's direction, after his own review of the upstream code.

- Source: https://github.com/Jellify-Music/App (Jellify-Music)
- License: MIT (see LICENSE in this folder)
- Status: REFERENCE ONLY. Nothing here is imported by Scraftie or included in its build. The correction pass adapts these files to Scraftie's stack (react-native-track-player instead of Nitro Player, Scraftie theme tokens instead of Tamagui).

Files:
- src/components/Queue/index.tsx — the drag list (react-native-drax DraxList over LegendList)
- src/components/Queue/components/track.tsx — one row: drag handle, tap-to-play, remove
- src/components/Queue/components/header.tsx — queue header
- src/stores/player/queue.ts — zustand store: queue + currentIndex, persisted (500 cap)
- src/player/queuing/reorder.ts — the reorder commit: remember track, reorder, read back actual queue, re-derive index by ID, single setState
- src/configs/styling/drax.ts — dragged-row hover style (opacity 0.9, scale 1.05)
