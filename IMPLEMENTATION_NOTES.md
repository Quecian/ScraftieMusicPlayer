# Scraftie Music — Redesign Implementation Notes

Built 2026-11-27 in `~/workspace/scraftie-music-player` from the uploaded
project (split 7z, reassembled byte-perfect), per
`player-design-and-gesture-spec.md` and boards menu-v7 / now-playing /
queue-v2 / midnight-vinyl.

## Verification

- `npm install` (prior run): 674 packages, exit 0; postinstall
  patch-package applied `react-native-track-player@4.1.2 ✔`.
  patches/ and the postinstall script untouched.
- `npx tsc --noEmit`: **PASS (exit 0)**, run after all changes.
- `npx expo export --platform android`: **PASS** — Metro/Hermes bundle
  produced (7.2 MB), so all imports, the worklets Babel transform, and
  the gesture/draggable wiring resolve at bundle time.
- `npx expo lint`: first run auto-installed eslint 9 + eslint-config-expo
  (project tooling did this; they are new devDependencies in package.json,
  no existing versions changed) and then its own version check rejected
  the result — `npx eslint src index.ts` was run directly instead:
  13 errors / 3 warnings remain, all either pre-existing code
  (template `use-color-scheme.web.ts`, tailnet-banner apostrophe) or the
  new React Compiler rules flagging the codebase's established
  fetch-in-effect data pattern, which the original screens also used.
  No lint errors indicate a functional defect.
- Not done: on-device build/run. Native behavior (audio focus against
  other apps, notification tap, gesture feel, download over tailnet)
  needs a dev build on DeGarrius's phone — this environment has no
  Android toolchain/emulator.

## A. Midnight Vinyl theme — DONE

- `src/constants/theme.ts` rewritten: `Vinyl` palette (matte black
  #0A0908, warm amber #F5A524, warm borders/text), both color schemes
  resolve to it (dark-only by design). `AuroraGlass` palette recorded
  as a constant, explicitly marked Theme #2 / not built; Settings
  shows it as "not built yet" — no fake switcher.
- Vinyl motif: `VinylDisc` component (concentric-groove disc with
  amber label, pure Views) used on the connect screen, drawer footer,
  and screen headers.
- Connect screen: blue button/black template look replaced — amber
  Connect, warm inputs, disc mark, "Your library, your server" voice.
- app.json splash + adaptive-icon backgrounds changed from blue
  (#208AEF / #E6F4FE) to matte black. Tailnet banner button recolored
  amber (its warm-brown palette already fit).

## B. Navigation / drawer — DONE

- Bottom tab bar removed: template `explore.tsx` route and
  `app-tabs.tsx` / `app-tabs.web.tsx` deleted; the Stack in `_layout`
  hides its header app-wide and screens use a custom `ScreenHeader`
  (hamburger or back chevron + vinyl mark).
- `AppDrawer` rendered once in the root layout; opened by hamburger
  or a left-edge swipe (16px edge strip with a Pan gesture, so it
  never fights lists/waveform). Profile header: tap avatar/name →
  `/profile` (personalized settings: display name persisted in
  AsyncStorage prefs, account/server identity, logout); gear at the
  right of the same row → `/settings` (app functionality).
- Options: Artists (real `getArtists`, expandable to that artist's
  albums), Albums (home), **Playlists primary/highlighted** (real
  `getPlaylists`/`getPlaylist`), Radio Stations (real
  `getInternetRadioStations`), Recently Played, Recently Added
  (server `newest` album list). Downloads added as a seventh option
  (needed to reach storage management; the board's library screen
  also shows Downloads).
- Social grid: 2×3 alphabetical (Discord, Facebook, GitHub / TikTok,
  Twitter, YouTube), 40px circles — smaller than the 21px-aligned
  menu rows per the spec's sizing note. PLACEHOLDER: lucide v1.82
  removed brand icons, so cells use two-letter monograms + labels;
  and no personal profile URLs were ever provided, so taps open each
  service's public home. Swap real URLs into `SOCIALS` in
  `app-drawer.tsx` when they exist.

## C. Now Playing — DONE

- Layout per spec/board: "Playing X of Y" pill (real queue index,
  refreshed on track change), cast + overflow top-right, huge rounded
  art, background tint sampled from the art via
  react-native-image-colors (darkMuted on Android), re-sampled on
  every track change, dark scrim over it for legibility.
- Amber waveform seekbar (`WaveformSeekbar`): 56 bars, heights
  deterministic from the track id (stable per track — decorative
  shape, NOT real audio analysis; no such data exists client-side),
  filled portion tracks real progress, drag scrubs / tap seeks.
- Format line: shows `SUFFIX • bitRate kb/s` when Navidrome reports
  them for the file (threaded through a track-meta map in
  playback.ts); omitted when absent. Sample rate is not exposed by
  the Subsonic song payload, so it is never shown rather than faked.
- Transport: prev, −10s (seekBy), big amber play/pause, +10s, next.
- Action row: Repeat (cycles Off→Queue→Track, real), Shuffle (real —
  see D note), Radio (navigates to the real Radio Stations screen),
  Sleep timer (real local timer, pauses playback at expiry, live
  countdown on the button, cancel in the panel), Favorite (real
  Subsonic star/unstar, state loaded from getStarred2 at session
  start), Lyrics (real getLyrics attempt; panel shows lyrics when
  the server has them, honest "No lyrics for this track" otherwise),
  Equalizer — PLACEHOLDER notice only: RNTP/Android expose no EQ to
  the app, so the button says exactly that instead of faking sliders.
  Cast — PLACEHOLDER notice: no cast backend exists in the app.

## D. Gestures + Queue — DONE

- Album-art Pan gesture: swipe L/R = prev/next (tint re-samples via
  the artwork effect), swipe up = queue, swipe down = collapse/back.
- Mini-player: tap or swipe-up expands to Now Playing; hidden on
  player/queue screens.
- Queue screen (`/queue`): header with collapse chevron, shuffle +
  repeat wired to the same helpers as the player; subheader
  "X of Y • total runtime • ends <time>" computed from real queue
  durations and current position; search field (filters the list;
  drag is disabled while filtering, with a note saying so) + source
  chip showing where the queue came from (album/playlist name etc.,
  set by playSongs' source label).
- DraggableFlatList rows: drag handle (long-press), thumbnail, title
  + E badge (rendered only when the track object actually carries an
  explicit flag — Subsonic rarely sends one, so it will usually be
  absent rather than invented), artist, duration, 3-dot menu (Play
  from here / Download / Remove from queue). Reorder applies to the
  REAL queue via TrackPlayer.move. Current row amber-highlighted
  with a live progress line. Amber mini-player pinned at the bottom.

## E. Audio focus fix — DONE (config + event handling)

- `setupPlayer`/`updateOptions`: `android.alwaysPauseOnInterruption:
  true` + `AppKilledPlaybackBehavior.ContinuePlayback`,
  Music content type (unchanged), JumpForward/JumpBackward
  capabilities (10s) added.
- Playback service RemoteDuck handler: permanent loss → pause and
  stay (no auto-resume flag set); transient loss → pause and remember
  *we* paused it; resume only on the focus-regained event and only
  if we were the ones paused by the interruption. RemoteStop stops
  (focus abandonment is native to RNTP on stop). This is the exact
  inverse of the reported bug (duck-then-resume-over-other-audio).
- Caveat: focus behavior is native; it is implemented per RNTP
  4.1.2's documented semantics but only provable on a device next to
  another audio app.

## F. Notification tap fix — DONE

- New route `src/app/notification.click.tsx`:
  scraftiemusic://notification.click now lands on a real screen that
  immediately `router.replace('/player')`. Registered in the Stack.

## G. Offline listening — DONE

- `src/services/downloads.ts`: registry in AsyncStorage
  (`scraftie.downloads.v1`) + in-memory mirror; files in
  `documentDirectory/scraftie-downloads/<id>.<suffix>` via
  expo-file-system **legacy** API (the v58 docs' legacy surface —
  createDownloadResumable gives real progress callbacks).
  Downloads use the Subsonic `download` endpoint with the client's
  existing token-auth/proxy URL builder (so tailnet routing applies);
  on a non-2xx it falls back to `stream`. No registry entry is
  written until the file completes.
- UI/state: `use-downloads` zustand store (entries, per-track
  progress %, bulk label/progress, last error). Download buttons on
  album rows, playlist rows, search results, queue rows, and the
  player overflow menu; "Download album" / "Download all" (playlist)
  bulk actions with % progress; per-track % while downloading,
  amber check when downloaded.
- Playback: `resolveTrack` prefers the local file when the
  "Prefer downloaded copies" setting is on (default) and the file
  still exists on disk; downloaded tracks play in library, queue,
  player, and from the Downloads screen identically to streamed ones.
- Downloads screen: total count/size, device free space
  (getFreeDiskStorageAsync), per-item delete, clear-all with
  confirmation. NetInfo backs the "Wi-Fi only downloads" setting —
  the service refuses with a clear message on non-Wi-Fi.
- Settings that are real: Prefer downloads, Wi-Fi-only downloads
  (both persisted via `services/prefs.ts` and actually read by the
  playback resolver / download service).

## Other

- Recently Played: Subsonic has no per-song history endpoint, so the
  app records every active-track change locally
  (`services/recent.ts`, capped 100, de-duped) and the screen renders
  exactly that — real local data, honest empty state before first play.
- Shuffle: RNTP v4 has no shuffle mode. Implemented on the real
  queue: enabling snapshots upcoming-track order and permutes it via
  TrackPlayer.move; disabling restores the snapshot. The active track
  never moves, so playback is never interrupted.
- babel.config.js created (did not exist): babel-preset-expo +
  `react-native-worklets/plugin` last, as Reanimated 4 requires.
  GestureHandlerRootView wraps the root layout.
- Preserved untouched in behavior: Subsonic client core/auth,
  tailnet services + native module interface, session
  save/load/expiry, playback service registration in index.ts,
  album sorting, search. Subsonic client was only *extended*
  (playlists, radio, starred, lyrics, download URL, song format fields).

## Device build fix (2026-11-27, after first `expo run:android` attempt on his machine)

First device build failed at `:react-native-image-colors:compileDebugKotlin` — "Inconsistent JVM Target Compatibility: compileDebugJavaWithJavac (17) vs compileDebugKotlin (24)". Root cause: react-native-image-colors' android/build.gradle only sets compileOptions/kotlinOptions when AGP major < 8; this project is on AGP 9, so its Kotlin tasks defaulted to the JDK running Gradle (24/25) while its Java tasks got 17 from the RN/Expo defaults. Fix applied in `android/build.gradle` (root): a `subprojects` block forcing every KotlinCompile task to `jvmTarget = JVM_17` via the KGP 2.x compilerOptions DSL. He copies the updated android/build.gradle over his and reruns `npx expo run:android --device`. NOTE: this edit lives in the generated android folder — a future `expo prebuild --clean` would lose it and the failure would return; reapply the block after any clean prebuild (same caveat as the tailnet build.gradle edit).

## Prebuild wiped the JVM fix — permanent plugin fix (2026-11-27, later)

As predicted above, his `npx expo prebuild --platform android` (run to bake the new icons) regenerated android/build.gradle and wiped the JVM_17 subprojects block; the image-colors build failure returned identically (17 vs 24, plus the new line "Kotlin does not yet support 25 JDK target, falling back to Kotlin JVM_24"). Permanent fix: `plugins/with-kotlin-jvm-target.js`, an Expo config plugin (withDangerousMod on android) that appends the same subprojects block to the root android/build.gradle on every prebuild if absent; registered in app.json plugins as "./plugins/with-kotlin-jvm-target.js". Verified: node --check passes, module loads, app.json valid JSON. Quick unblock without the plugin: re-paste the block at the end of android/build.gradle and run expo run:android WITHOUT prebuilding again. Also re-verify the tailnet.aar implementation line in android/app/build.gradle after any prebuild (exact line: implementation(files("../../modules/scraftie-tailnet/android/libs/tailnet.aar")) inside dependencies).

## v2.0 device-feedback fixes (2026-11-27, later still)

DeGarrius device-tested the redesign build and reported: menu/theme
loved; (1) he wants the design board's background in the app, not flat
black; (2) mini-player swipe-up to the queue didn't work for him;
(3) Home's search bar should be a button opening a dedicated search
screen with everything matching; (4) the albums Newest/A–Z/Random
buttons are clunky — he wants one sort icon with Date added ↑/↓,
Alphabetical ↑/↓, Randomize. All four addressed; Home's content
redesign explicitly deferred (his reference material to come).

Verification: `npx tsc --noEmit` PASS (exit 0);
`npx expo export --platform android` PASS (7.2 MB Hermes bundle).

### 1. Themed background

- `assets/images/theme-background.png` (new, 1080×2400, ~131 KB):
  generated procedurally with PIL from fixed coordinates (no
  randomness — re-running the generator reproduces the composition):
  matte black #0A0908 base, a barely-there warm center, a broad amber
  wash pooled at the bottom, two blurred amber bokeh orbs low in the
  frame (left larger, right smaller, each with a soft lit core, in
  the spirit of the icon underglow), gentle vignette pulling corners
  back to near-black. Measured: mean luminance ≈ 31, brightest glow
  pixel ≈ (122, 81, 23) — white/warm text and album grids stay
  perfectly readable everywhere.
- `src/components/screen-background.tsx` (new): `ScreenBackground`
  renders the asset as an absolute-fill Image behind its children.
  Mounted once in `src/app/_layout.tsx` around the whole app; the
  Stack's `contentStyle` background is now transparent.
- Root containers made transparent so the backdrop actually shows:
  index, artists, album detail, playlists, playlist detail, queue,
  radio, recently-played, recently-added, downloads, profile,
  settings, and the connect/login form. Cards, rows, drawer,
  mini-player, and sheets keep their opaque surfaces. The player
  keeps its album-art tint (not fought); notification.click keeps
  its flat root (transient redirect screen).

### 2. Swipe up = queue, made robust

- Mini-player (`src/components/mini-player.tsx`): tap still opens
  Now Playing, but the Pan now opens `/queue` — triggered by a
  drag of translationY < −30 OR a flick of velocityY < −500,
  activation offset lowered to −8px, failOffsetX kept so only
  clearly-vertical drags are claimed and the inner play/next
  buttons still tap normally. (Previously swipe-up expanded to
  the player, at a −24px threshold users found finicky.)
- Player album art (`src/app/player.tsx`): the up-swipe threshold
  dropped from 56px to 36px on the dominant axis; swipe-down
  collapse stays at 56px and L/R skip is unchanged.
- Caveat: gesture feel is only provable on-device; thresholds are
  now in one obvious place per component if they need tuning.

### 3. Search is a screen now

- `src/app/search.tsx` (new route, registered in the Stack):
  autofocus search box under a back header, 350ms-debounced
  `search()` (search3), results grouped in sections — Artists,
  Albums, Songs. Song rows play in context (queue = all result
  songs, source "Search"); album rows open the album; artist rows
  go to `/artists` (there is no artist detail route; the Artists
  screen expands an artist's albums inline). Honest states:
  "Search your library" before typing, spinner while searching,
  "No matches" naming the query when the server returns nothing.
- Home (`src/app/index.tsx`): the inline TextInput, its debounce
  effect, and the inline results view are gone. In their place, a
  fake search bar (Pressable styled exactly like the old field)
  that pushes `/search`, plus a search icon button in the header.
  All now-unused search state/imports removed from index.

### 4. Albums sort control

- The three mode chips (Newest / A–Z / Random) are removed. One
  sort button now sits in the Home header (ArrowUpDown icon + the
  active sort's short label: Newest / Oldest / A–Z / Z–A / Random)
  and opens a Vinyl-styled bottom sheet listing: Date added —
  newest first / Date added — oldest first / Name — A to Z /
  Name — Z to A / Random, with the current choice checked and
  amber. Random reshuffles on pull-to-refresh (fresh server fetch).
- Implementation: server types `newest` / `alphabeticalByName` /
  `random` at fetch size 120 (up from 60); oldest-first and Z–A
  reverse the fetched list client-side. HONEST LIMITATION, also
  stated in the sheet itself: the flips span the newest / A–Z 120
  only — in a library larger than 120 albums, "oldest first"
  starts at the 120th most recent addition, not the first album
  ever added (the Subsonic list API has no ascending-date type;
  true whole-library flips would need paged fetching).

### Not touched

android/, plugins/, patches/, package.json, app.json. No new
dependencies. Home's content/routes unchanged beyond the search
bar and sort control, per the out-of-scope ruling.

## Sheet architecture — player/queue are finger-tracked sheets now (2026-11-28)

Per DeGarrius's direction after device testing the route version
(he cited Symfonium): Now Playing and Up Next are no longer
navigation routes with threshold-swipe triggers. They are
finger-tracked SHEETS — drags move the surface 1:1 with the finger
and release settles by distance/velocity. The old trigger model
(onEnd threshold → router.push) is gone everywhere.

Verification: `npx tsc --noEmit` PASS (exit 0);
`npx expo export --platform android` PASS (7.2 MB Hermes bundle).
`npx eslint` on the touched files: 7 errors — 5 are the codebase's
established patterns carried verbatim into the extracted components
(fetch-in-effect, Date.now in render; same React Compiler rule
family as the 13 pre-existing errors), and 2 are that rule set
flagging `sharedValue.value = …` assignments inside gesture
worklets in player-sheet.tsx — the standard Reanimated mutation
pattern, which the rule doesn't model. No functional defects.
Not device-tested (no Android toolchain here): gesture arbitration
feel needs his phone, as before.

### State

- `src/store/use-store.ts` gained the sheet rest state:
  `sheet: 'mini' | 'player' | 'queue'`, `queueReturn: 'mini' |
  'player'` (opening the queue from the player returns to the
  player; from the mini bar or a deep link it returns to mini),
  and actions `setSheet / openPlayer / openQueue / closeQueue /
  collapseToMini`. Only REST state lives in zustand — live drag
  positions are Reanimated shared values.

### The overlay: src/components/player-sheet.tsx (new)

Mounted in `_layout.tsx` exactly where MiniPlayer used to sit. It
renders, in order: the mini bar (in flow), the player sheet
(absolute, zIndex 30), the queue sheet (absolute, zIndex 35,
opaque Vinyl background so it reads as a surface over the
art-tinted player). Drawer (50) and edge strip (40) stay above.
Sheets get `pointerEvents` from the rest state ('auto' only for
the topmost open sheet), so parked sheets never intercept touches.

- Shared values `playerY` / `queueY`: 0 = open, screen height =
  parked below the screen. A `useEffect` on the store state
  springs both to the state's rest positions — this one driver
  covers taps, route stubs, and the Android back button, and it
  harmlessly re-springs to wherever a gesture already settled.
- Gestures write the shared values directly in onUpdate (1:1
  finger tracking); onEnd they decide the outcome and commit the
  new rest state via runOnJS + store action.
- ALL tuning lives in one exported constant, `SHEET_TUNING`, at
  the top of player-sheet.tsx: playerCloseRatio 0.35,
  playerCloseVelocity 500, queueOpenRatio 0.30, queueCloseRatio
  0.30, queueFlingVelocity 500, artSkipDistance 48, and the shared
  settle spring (damping 26, stiffness 240). Tune feel THERE
  after device testing.
- Android back (BackHandler, registered only while a sheet is
  up): queue → beneath-layer, player → mini; otherwise falls
  through to normal navigation.

### Player sheet

- Body extracted verbatim (features intact: tint sampling,
  waveform seekbar, transport, action row, sleep timer, lyrics,
  overflow/download) into `src/components/player-content.tsx`.
  One structural change: the pill row + album art moved OUT of
  the body's ScrollView into a fixed header zone, so sheet drags
  there never fight scrolling; the rest still scrolls below.
- Drag down on the header zone or the art → the whole sheet
  tracks the finger down; release past 35% of screen height (or
  a >500 px/s downward fling) settles it into the mini player,
  otherwise it springs back to full. Chevron row tap still
  collapses (fallback).
- Album art gestures are a Gesture.Race: a horizontal pan
  (skip prev/next — deliberately still a trigger, it's a track
  skip, not sheet motion) vs the vertical sheet-drag pan, each
  with fail/active offsets so the first axis the finger commits
  to claims the gesture.
- Queue access from the player: a new grab strip pinned at the
  sheet's bottom edge (chevron-up + "Up next"). Dragging up on
  it pulls the queue sheet up 1:1; tapping it opens the queue
  too. In-content route pushes (Go to album, Radio) collapse
  the sheet first so it never lingers over the pushed screen.

### Queue sheet

- Body extracted verbatim (search, source chip, DraggableFlatList
  reorder via TrackPlayer.move, row menus, pinned amber mini
  bar) into `src/components/queue-content.tsx`.
- Drag-to-dismiss is attached to the HEADER zone only (chevron
  row): drag down tracks the finger; release past 30% (or fling)
  dismisses to the layer beneath, otherwise springs back. The
  list itself is never gesture-wrapped, so once the sheet is
  open its scrolling and long-press row reorder behave exactly
  as before. Chevron tap also dismisses; the pinned mini bar's
  tap swaps to the player sheet.

### Mini player

- `src/components/mini-player.tsx` no longer routes: it takes
  `onExpand` (tap → player sheet opens via the store + effect
  spring) and a `queueGesture` built by PlayerSheet. An upward
  drag on the bar pulls the QUEUE sheet up directly, tracked
  1:1; release past 30% or an up-fling completes it, otherwise
  it springs back down. Dismissing that queue returns to the
  library/mini state (queueReturn = 'mini'). Play/next buttons
  still tap normally (the pan only claims clearly-vertical
  drags, as before).

### Routes

- `src/app/player.tsx` and `src/app/queue.tsx` are now thin
  stubs: on mount they set the matching sheet state and
  `router.replace('/')`. The Stack registrations are unchanged,
  so scraftiemusic://player, /queue, and any stale redirects
  still resolve and land on the right sheet over the library.
- `src/app/notification.click.tsx` updated to match: it calls
  `openPlayer()` and replaces to '/', so a notification tap now
  ends with the player sheet open over the library.

### Honest limitations

- Gesture arbitration is implemented with the standard pattern
  (sheet drags live on header/art/grab zones; the queue list
  owns its own area once open) but cannot be proven off-device.
  Two spots to watch on the phone: (1) the art Race — a diagonal
  drag resolves to whichever axis activates first, per the
  offsets; (2) the player body's ScrollView starts below the
  art, so a downward drag that begins on the waveform/controls
  scrolls the body instead of dragging the sheet — the sheet
  drag zones are the pill row and the art, by design.
- The player sheet is always mounted (parked off-screen) once
  the layout mounts, so PlayerContent's effects (tint sampling,
  queue info) run even while collapsed. They already ran
  whenever the route was visited; cost is one image-colors
  sample per track change, same as before.
- `queueReturn` is a single remembered layer, not a stack: the
  sheet model only ever has mini → player → queue, so one
  return slot is the whole truth.

## Artists expanded albums — fixed-size horizontal swipe row (2026-11-28)

Device feedback (his screenshots): expanding an artist squeezed ALL their albums into one row — Eminem's 16 albums rendered as 16 tiny circles with "…" labels, while Drake's 3 albums showed 3 full-size cards. Root cause in code: `AlbumCard`'s root style is `flex: 1, maxWidth: '48.5%'` (flexBasis 0%) with `width: '100%'` art — it has no intrinsic size and is designed to be sized by the 2-column library FlatList. artists.tsx rendered the cards as direct children of a `flexDirection: 'row', flexWrap: 'wrap'` View; with every child's flexBasis at 0, Yoga never triggers a wrap (total hypothetical size ≈ 0), puts all N cards on one line, and flexGrow splits the row into N equal slices — correct-looking at N=3 by accident, crushed at N=16.

Fix (Symfonium behavior, his words — same card size regardless of count, swipe left/right through them):
- `AlbumCard` (src/components/library-ui.tsx) gained an optional `width` prop: when passed, the card renders at `{ width, flexShrink: 0 }` instead of the grid style. Grid call sites (index, recently-added) pass nothing and are unchanged.
- artists.tsx: the wrapping View is replaced by a horizontal FlatList (virtualized for the 39-album case) with fixed card width = `floor(windowWidth / 3) - 24` (min 84) via useWindowDimensions — ~3 cards across at the same scale as the old 3-album view, next card peeking ~20dp at the edge — 12dp separators, `snapToInterval = cardWidth + 12`, `decelerationRate="fast"`. All albums render (no cap); tap still opens /album/[id] via AlbumCard's existing onPress; artist rows and expand/collapse untouched.
- Checked for the same pattern elsewhere: search results render artists/albums as full-width rows (ArtistResultRow/AlbumResultRow), not cards — no squeeze there or anywhere else. artists.tsx was the only occurrence.

Verified: `npx tsc --noEmit` PASS, `npx expo export --platform android` PASS (7.2 MB bundle). Targeted eslint on the two touched files: library-ui clean; artists.tsx shows only the pre-existing fetch-in-effect warning class (line 59, untouched original code). JS-only change — no prebuild needed.

## Player layout — dead bottom space removed (2026-11-28)

Device feedback (his screenshot): the bottom ~25% of the Now Playing sheet was dead void — the content column stacked at the top and ended well above the bottom edge. Layout-only fix in `src/components/player-content.tsx`; no behavior, gesture, or tuning changes (player-sheet.tsx untouched — its grab strip rendering lives in player-content.tsx and only its padding changed).

- **Distribution:** the player body's ScrollView content is now grouped into blocks — waveform+times, metadata (title/artist/album), transport, and an actions block (action row + sleep panel + lyrics panel + notice, grouped so distribution never tears an expanding panel away from its button) — with the collapse row last. The content container uses `flexGrow: 1` + `justifyContent: 'space-between'`, so when the content is shorter than the sheet the groups spread across the full height with balanced gaps; when panels expand past the height, the container grows and scrolls as before, with the groups' existing margins as minimum gaps.
- **Art size:** was a fixed 320×320. Now computed from `useWindowDimensions`: `max(272, min(windowWidth − 40, windowHeight × 0.42, 380))` — grows modestly on tall screens, shrinks slightly on short ones so the control cluster still fits; width (screen minus header padding) remains the hard limit.
- **Collapse hint:** the text under the chevron was trigger-model wording ("Drag the art down or tap to collapse"). Shortened to "Drag down to collapse" — kept rather than removed, since the chevron row is also the tap fallback and the sheet-drag zones (pill row, art) aren't otherwise labeled.
- **Grab strip:** confirmed pinned in flow at the sheet's very bottom (nothing can hide behind it; the scroll content's bottom padding is unaffected). Its touch height was ~41px; inner vertical padding raised 11 → 14, bringing the strip to ≈47px including its top border — a comfortable, unmistakable queue handle (chevron-up + "Up next", amber on a bordered translucent bar) that the lowered control cluster does not crowd: the collapse row ends the scroll area above it with the distribution gaps, not against it.

Verified: `npx tsc --noEmit` PASS (exit 0); `npx expo export --platform android` PASS (7.2 MB Hermes bundle). JS-only — no prebuild needed.

## Player bottom — collapse directions removed, half their height to the queue strip (2026-11-28)

Device feedback (his screenshot of the sheet build, which he likes): the collapse row at the bottom of the player content — chevron + "Drag down to collapse" hint — should go entirely, directions and all, and half the height it occupied should be given to the "Up next" grab strip below it. His reason: large fingers; an up-swipe starting at the phone's very bottom edge keeps getting claimed by Android's system Home gesture, so a taller strip moves the effective start of the queue pull higher and gives a bigger target. Layout-only change in `src/components/player-content.tsx`; no gesture logic, no SHEET_TUNING, no player-sheet.tsx changes.

Measured heights:
- Collapse row as rendered: marginTop 22 + chevron 22 + gap 2 + hint text ≈14 (fontSize 11) ≈ **60px** total.
- Queue grab strip before: inner paddingVertical 14×2 + ~18 content + 1 top border ≈ **47px**.
- Queue grab strip after: inner paddingVertical 28×2 + ~18 content + 1 top border ≈ **75px** — a **+28px** increase, i.e. roughly half the removed row's ~60px, per his split.

Changes:
- Collapse row removed outright: the Pressable (chevron + hint text) is deleted, along with its `collapseRow`/`collapseText` styles and the now-unused `ChevronDown` import. No replacement text. The tap-the-chevron collapse fallback goes with it, as he accepted — collapsing is now drag-down on the pill row/art, or the Android back button (BackHandler in player-sheet.tsx, unchanged). `onCollapse` is still used by the no-track back link and the in-content route pushes (Go to album, Radio).
- Grab strip stays exactly where it was — in flow at the sheet's very bottom, top border intact — only its inner vertical padding rose 14 → 28. No system-gesture workarounds added; the win is purely target size and pull-start height.
- Distribution: the freed ~60px is absorbed by the existing `flexGrow: 1` + `space-between` content container — the remaining groups (waveform, metadata, transport, actions block) spread with slightly larger balanced gaps, the actions block now ends the scroll area above the strip. No margins needed adjusting; no new void, nothing crowds the taller strip.

Verified: `npx tsc --noEmit` PASS (exit 0); `npx expo export --platform android` PASS (7.2 MB Hermes bundle). Targeted eslint on player-content.tsx: only the 3 pre-existing React Compiler set-state-in-effect errors in untouched effects (tint sampling / queue info) — nothing new. JS-only — no prebuild needed.

## Home screen — Symfonium-style sections replace the Albums grid (2026-11-28)

DeGarrius's ruling, with a Symfonium screen recording as reference: Home must not be the Albums page. Home is now a vertical scroll of titled, horizontally swipeable sections (top 20 each), with two differentiators he specified: cards carry a subtle amber BORDER (Midnight Vinyl treatment), and the top-20 songs section is a looping carousel of 5-song pages. Tapping a section title opens its complete list. The parked Home redesign is un-parked by this build.

Verified: `npx tsc --noEmit` PASS (exit 0); `npx expo export --platform android` PASS. Targeted eslint on all touched files: 2 errors, both the codebase's established fetch-in-effect React Compiler pattern (same family as the pre-existing set) — no new error kinds. JS-only — no prebuild needed.

### The border treatment

- One new theme token: `Vinyl.cardBorder = 'rgba(245, 165, 36, 0.30)'` in `src/constants/theme.ts` — defined once, consumed everywhere.
- Applied to: `AlbumCard`'s art (in library-ui.tsx, so the bordered look is consistent wherever that card renders — Home rows, section grids, Artists rows), the new TrackCard art, the artist circles (amber ring), all in the Vinyl surface style (backgroundElement fill behind art).

### Data layer — src/services/home-sections.ts (new)

One module owns every section's key, title, kind, and data source; Home renders the top-20 shape (`loadHomeSections`, all sections fetched in parallel, any section that errors or returns empty renders NOTHING — no stuck spinners, no empty headers), and the section route renders the full shape (`loadSection(session, key, full=true)`). Pull-to-refresh re-fetches everything (Random/Rediscover reshuffle per fetch — Navidrome re-randomizes per call). The fake search-bar Pressable (→ /search) and ScreenBackground are unchanged.

Sections (Home order) and sources:
- **continue-tracks** — local Recently Played (deduped by id, most recent first), track cards.
- **recent-albums** — getAlbumList newest, 20 (full list: 120).
- **random-albums** — getAlbumList random, 20 (full: 120).
- **favorite-albums / favorite-tracks / favorite-artists** — new `getStarred()` wrapper in subsonic.ts (getStarred2: albums + songs + artists in one call; the existing getStarredSongs is untouched). Hidden when the user has starred nothing of that kind.
- **rediscover-albums** — a second, independent getAlbumList random fetch.
- **last-played-albums** — getAlbumList recent, 20 (full: 120).
- **random-artists** — getArtists flattened, shuffled client-side.
- **continue-albums** — derived from local history (see enrichment note below); fallback below.
- **most-played** — the carousel; local play counts (see below).
- **last-played-artists** — distinct artist names from local history in play order, matched by name against the server artist index for art/album counts; unmatched names render as monogram circles (entries carry artist names, not ids).

### Play-history enrichment + play counts

- **Enrichment:** history entries previously stored only id/title/artist/album/duration — no albumId, no coverArt. `TrackMeta` (playback.ts) now also carries `coverArt`, and the PlayHistoryRecorder in _layout.tsx attaches `albumId` + `coverArt` from the track-meta map when recording. New plays therefore know their album and art; older entries don't.
- **continue-albums** derives distinct albumIds from history in play order and fetches each album (getAlbum). When NO entry carries an albumId (e.g. a history recorded entirely before this build), it falls back to getAlbumList type=recent — the honest substitution, per spec.
- **Play counts:** `src/services/recent.ts` gained a sibling store (`scraftie.play-counts.v1`, AsyncStorage, same pattern): a per-song `{ song, count, lastPlayedAt }` map. `recordPlayed` now also increments the counter on every play. On first read the store seeds itself ONCE from the existing history — note the history list is de-duplicated by song, so each historical song seeds at count 1 ranked by playedAt; true repeat counts accumulate from this build forward. Ranking: count desc, tie-break most recent. Carousel renders with whatever exists (pages of up to 5); the section hides only at zero counted songs.

### The carousel (Most played tracks)

- `MostPlayedCarousel` in `src/components/home-sections.tsx`: pages of 5 SongRows (20 songs = 4 pages), paging horizontal FlatList, standard clone-page infinite loop — data is [last page, ...pages, first page], initial index 1, and `onMomentumScrollEnd` silently jumps (animated: false) from a settled clone to its real page. Wraps in both directions. Amber page dots reflect the logical page. Rows tap to play in the full top-20 queue context (source "Most played tracks"); rows are not individually swipeable — the page owns the horizontal gesture. A single page (≤5 songs) renders without clones or dots.
- Caveat: the silent-jump pattern is standard but its feel (any one-frame seam on the jump) is only provable on-device, like all gesture work here.

### Full-list route — src/app/section/[key].tsx (new, Stack-registered)

Keys: continue-tracks, recent-albums, random-albums, favorite-albums, rediscover-albums, favorite-tracks, favorite-artists, last-played-albums, random-artists, continue-albums, most-played, last-played-artists. Album kinds → the existing 2-column AlbumCard grid at fetch size 120; track kinds → full SongRow lists (full starred list / full local history / full counts ranking); artist kinds → full-width artist rows mirroring the Artists screen, tap → /artists (no artist detail route exists). Unknown keys get an honest empty state.

### What went away

- Home's album grid AND its sort sheet (Newest/Oldest/A–Z/Z–A/Random modal) are gone from the Home screen — the grid's job is now done by the section full lists (the drawer's Albums entry still lands on Home; Recently Added in the drawer is unchanged). If the sort control is missed, it belongs on the section route for album lists, not back on Home.
- Files created: src/services/home-sections.ts, src/components/home-sections.tsx, src/app/section/[key].tsx. Changed: src/app/index.tsx (rewritten), src/app/_layout.tsx (recorder enrichment + Stack registration), src/lib/subsonic.ts (getStarred), src/services/recent.ts (play counts), src/services/playback.ts (TrackMeta.coverArt), src/components/library-ui.tsx (AlbumCard art border), src/constants/theme.ts (cardBorder token). android/, plugins/, patches/, package.json, app.json untouched; no new dependencies.

## Album lists uncapped — paged fetching retires the 120 window (2026-11-28)

Device report from DeGarrius: the Albums lists don't show all his
albums — they silently stop at a certain number, while search and
by-artist browsing find everything. He was right, and the caps were
ours. This fix retires the "HONEST LIMITATION" recorded in the
v2.0 sort section above (flips/lists spanning only a fixed fetched
window): ordered album lists now page to the true end of the
library.

State of the copy when fixed (the layout had moved since the sort
work): `src/app/albums.tsx` and its sort sheet no longer exist —
the Home rewrite removed them and the drawer's Albums entry lands
on Home. `getAlbumList` in subsonic.ts already accepted an
`offset` parameter (added in an earlier change); it just had no
caller passing one. The live caps were:

- `src/services/home-sections.ts`: full section lists fetched at
  `FULL_ALBUM_FETCH = 120` — recent-albums, last-played-albums,
  random-albums, rediscover-albums all stopped at 120.
- `src/app/recently-added.tsx`: one flat fetch at size **60**.

### What changed

- **`src/services/album-paging.ts` (new):** `ALBUM_PAGE_SIZE =
  120`; `appendAlbums(existing, page)` (dedupe by id, order
  preserved); `fetchAllAlbums(session, type, limit?)` — pages an
  ordered list type (newest / recent / alphabeticalByName) with
  size+offset, advancing the offset by raw page length, until the
  server returns a short/empty page. A 200-page guard (24,000
  albums) stops a misbehaving server; it is not a library cap.
- **Section full lists** (`home-sections.ts` via `loadSection`,
  rendered by `src/app/section/[key].tsx`, whose stale "fetch
  size" comment was updated): recent-albums and
  last-played-albums in full mode now use `fetchAllAlbums` — the
  complete library in native order. The continue-albums
  recent-fallback pages the same way up to its cap. Random full
  lists (random-albums, rediscover-albums) deliberately stay a
  single 120 fetch, renamed `RANDOM_FULL_FETCH` with the reason
  in a comment: the server re-randomizes per call, so offset
  paging a random list would duplicate some albums and skip
  others; random reshuffles on refresh instead. Home rows are
  unchanged (top 20 by design).
- **Recently Added** (`recently-added.tsx`): true incremental
  paging — first page (120) up front, `onEndReached` (threshold
  0.5) appends the next page until a short page ends the list,
  footer spinner while a page loads, pull-to-refresh restarts
  from page one (new — the screen had none). Paging state lives
  in refs (offset advances by raw page size; a run id drops
  stale in-flight pages after a refresh); appends are deduped
  by id. A failed later page ends paging quietly — loaded albums
  stay, refresh retries. First-page errors keep the existing
  ErrorState.
- Checked for other instances of the pattern: artists.tsx gets
  an artist's albums from getArtist (server returns them all —
  no list-size cap); search uses search3; Home rows are top-20
  by design. No other album grid fetches a flat capped list.

### Verification

- `npx tsc --noEmit` PASS (exit 0). One fix along the way:
  RN 0.88's `ListFooterComponent` type rejects `null` — the
  footer passes `undefined` when idle.
- `npx expo export --platform android` PASS.
- `npx eslint` on the touched files: 2 errors, both the
  codebase's established fetch-in-effect React Compiler pattern
  — one on untouched original code in section/[key].tsx, one in
  recently-added.tsx whose ORIGINAL version was verified to
  produce the same error (plus an unused-import warning the
  rewrite eliminates). No new error kinds. album-paging.ts and
  home-sections.ts are clean.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed.

## Backlog batch — queue drag, drawer menu, interruption mitigation (2026-12-07)

DeGarrius un-parked BACKLOG items 2, 3, and 4 for today ("I do want
to work out these kinks, and I need to do them today"). All three
shipped in one JS-only batch; no native changes, no prebuild.

### Item 2 — queue drag starts on a long-press anywhere on the row

- `src/components/queue-content.tsx`: the row's main Pressable
  (thumbnail / title / artist / duration — the whole body of the
  row) now carries `onLongPress={drag}` with `delayLongPress={200}`,
  in addition to the grip handle's existing long-press (120ms).
  The GripVertical icon stays as the visual cue but is no longer
  the only way to start a drag — the right-edge target that large
  fingers on a curved screen couldn't reliably hit is now
  optional. Plain tap on the row still skips to that track
  (unchanged `onPress`); list scrolling is unaffected (a scroll
  gesture cancels the press before the long-press fires — the
  standard DraggableFlatList pattern). The 3-dot menu button keeps
  its own tap behavior. Filtering still disables reorder via the
  existing `onDragEnd` guard.

### Item 4 — drawer highlight follows the route; drawer reachable from detail screens

- `src/components/app-drawer.tsx`: the `primary: true` flag on
  Playlists (a design-board decision that read as a permanent
  false "you are here") is gone. Highlight is now purely
  `active = pathname === opt.route`, with one deliberate
  exception: the Albums option points at '/', and Home lights
  NOTHING — Home is the library root, not a drawer destination.
  Detail/unlisted routes (/album/[id], /playlist/[id],
  /section/[key], /search, ...) match no option exactly, so
  nothing lights there either. The amber wash + bar + label
  styling is unchanged, just driven by `active` alone.
- `src/components/screen-header.tsx`: every `back` header now
  renders the back chevron AND a hamburger beside it (same
  `setDrawerOpen(true)` store action the root headers use). This
  one shared component covers album detail, playlist detail,
  section lists, artists, playlists, radio, recently played/added,
  downloads, search, profile, and settings — the drawer is no
  longer unreachable from any of them. The back button itself is
  untouched.

### Item 3 — interruption silence: defensive mitigation on focus regain

- `src/services/playback-service.ts`: in the RemoteDuck regain
  branch (transient loss we paused for), the handler now calls
  `TrackPlayer.setVolume(1)` before `TrackPlayer.play()`, and
  play() is issued unconditionally on that path, so a wedged
  output state gets kicked on every regain. This targets the
  reported symptom — after two quick nav interruptions, position
  advances but no audio comes out — in case an interruption left
  the volume attenuated or the output half-resumed.
- HONEST STATUS: this is a MITIGATION, not a confirmed fix. The
  isolation test (two quick interruptions on phone speaker /
  earbuds, no car Bluetooth) has still NOT been run, so app vs.
  2015 Subaru Legacy head unit remains undecided. If the silence
  only happens in the car, this change is harmless and the item
  closes as a head-unit quirk; if it happens off Bluetooth too,
  this is the recovery path and the test result decides whether
  more is needed. Interruption policy is UNCHANGED: permanent
  loss = pause and stay paused; transient loss = pause and resume
  on regain; no ducking introduced (spouse's preference).

### Verification

- `npx tsc --noEmit` PASS (exit 0).
- `npx expo export --platform android` PASS.
- `npx eslint` on the four touched files: 2 errors, both in
  queue-content.tsx on untouched original code (setState-in-effect
  line 92, Date.now-in-render line 105) — the codebase's
  established React Compiler pattern family, recorded in every
  prior section. app-drawer.tsx, screen-header.tsx, and
  playback-service.ts are clean. No new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed. Gesture and
  audio behavior are only provable on his device, as always.

## Interruption handling rebuilt — intent model, class-based policy, all fades (2026-12-07, evening)

Two dispatches landed as one rework. First, DeGarrius localized
BACKLOG item 3 himself (17:01): the double-interruption silence is
NOT navigation-specific and NOT the Subaru head unit — playing a
video on the phone reproduces it exactly (video takes focus, music
pauses; after two stop/play cycles the position advances with no
audible audio until a manual pause→play). The 2026-11-28 isolation
test is answered by that report: the bug lives on the app/phone
side. Then, across 17:04–17:09, he replaced the interruption
policy itself with three rulings, recorded below; the build
implements the final shape, not the intermediate ones.

### Native ground truth (verified against installed sources)

RNTP 4.1.2 delegates playback to KotlinAudio 2.1.0. Read in
node_modules and the KotlinAudio source (BaseAudioPlayer):

- RNTP sets KotlinAudio's `handleAudioFocus = false` (option
  `autoHandleInterruptions`, default false, never set by this
  app). In that mode the native side NEVER pauses or resumes the
  player. It only: abandons focus on permanent loss, applies an
  instant 0.5 `volumeMultiplier` on a duck request (restored to 1
  on the next focus change of any kind, via its wasDucking flag),
  and emits the focus event. All pause/resume decisions are JS's.
- Every focus change reaches JS as ONE event type, RemoteDuck
  { paused, permanent }, mapped from Android as:
  AUDIOFOCUS_LOSS → { true, true };
  AUDIOFOCUS_LOSS_TRANSIENT → { true, false };
  AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK → { paused =
  alwaysPauseOnInterruption, false };
  AUDIOFOCUS_GAIN / anything else → { false, false }.
  Consequence: a duck request and a focus regain are
  PAYLOAD-IDENTICAL. Any handler must disambiguate from state.
- The volume property is asymmetric around the native duck
  multiplier: getVolume() returns the EFFECTIVE volume (base ×
  multiplier) while setVolume(v) writes v × multiplier into the
  player. Reading the volume mid-duck and writing it back as if it
  were the base compounds the multiplier across cycles.

### Root cause of the double-cycle silence (JS side)

The old handler kept one boolean (`pausedByInterruption`) and, on
transient loss, recorded the interruption only if a live
getPlaybackState() read said Playing/Buffering at that instant.
Across two quick cycles the second loss can land while the engine
is still transitioning back from the first regain — the read says
not-playing, the loss goes unrecorded, the native side has acted
on the focus change anyway, and the matching regain finds the
flag false and does nothing: engine playing, output wedged, until
the user's manual pause→play forces a full state cycle. The flag
also had three invisible co-owners: UI pauses, remote pauses, and
the sleep timer never touched it, so a regain could equally
auto-resume OVER a deliberate pause. One boolean, no intent model
— that is the drift, and it is fixed at the root below rather
than with another layer of re-assertion.

### What was built

- **`src/services/playback-intent.ts` (new):** the shared state
  module (TrackPlayer-only imports, safe for the headless
  service). Holds (a) user INTENT ('playing' | 'paused') and
  (b) the tracked BASE volume plus the single volume ramp.
  Every deliberate play/pause in the app now records intent:
  the three UI toggles (mini-player, player-content,
  queue-content), RemotePlay/RemotePause/RemoteStop, playSongs
  (playback.ts), radio playStation, and the sleep timer's pause
  (a deliberate pause a regain must never undo). `userPlay()`
  restores the base volume to full before playing, so a manual
  resume after ANY interruption sequence starts clean — never
  silent, never double-faded.
- **The ramp:** one ramp at a time, 500ms in 25ms steps, working
  from the tracked base (never a getVolume() read). Starting a
  ramp or any cancel/reset supersedes the running one and settles
  its promise false, so an awaiting caller (the fade-out) knows it
  no longer owns the player and must not act — this is what makes
  "user presses play mid-fade-out" resolve correctly. The ramp
  takes the native multiplier in effect as a parameter and aims
  through it, so effective levels land exactly on target.
- **`src/services/playback-service.ts` (rewritten handler):** a
  state machine over `ducked` and `pauseClassGainPending`:
  - { permanent: true } → fade to zero (0.5s), pause, restore
    stored volume to full while paused, stay paused.
  - { paused: true } (PAUSE class) → same fade-out-and-pause,
    and intent is CONVERTED to a user pause: this class never
    auto-resumes (ruling 17:09). Its matching regain is marked
    pending so when it arrives it is consumed as this cycle's
    tail — never misread as a duck request, even if the user has
    since resumed manually. A duck in progress is superseded
    (the native multiplier is already restored by this event).
  - { paused: false } with the pause-class tail pending →
    consumed, changes nothing.
  - { paused: false } while ducked → the prompt ended: fade back
    to full (multiplier already restored natively).
  - { paused: false }, not ducked, intent playing → a DUCK
    request: fade the effective level to DUCK_VOLUME = 0.2 over
    0.5s (base ramped 1 → 0.4 through the native 0.5 multiplier),
    keep playing. A 30s watchdog stands behind the duck state:
    prompts never last that long, so a still-standing duck is a
    lost/misread event and full volume is quietly restored.
  - { paused: false } while the user has playback paused →
    nothing (a duck request against silence).
  Accepted edges, documented in the service header: the native
  multiplier's two instants (the step to ×0.5 when a prompt
  starts, and the base restore when it ends) cannot be faded from
  JS — the fades smooth everything between them and end states
  are exact; and a duck re-dispatch arriving as the tail of a
  pause-class cycle is consumed as that cycle's gain (one missed
  duck) rather than risk ducking a manual resume.
- **`src/services/playback.ts`:** `alwaysPauseOnInterruption`
  flipped true → false, comment rewritten. With it true,
  KotlinAudio reports CAN_DUCK as paused: true and the duck class
  is indistinguishable from the pause class — the flip is what
  makes the navigation duck possible at all. (This supersedes the
  2026-11-27 rationale for the flag; the permanent-loss behavior
  it was protecting is unchanged, arriving as permanent: true.)
- The earlier same-day mitigation (unconditional setVolume(1) +
  play() on the RemoteDuck regain branch) is GONE with the
  handler rewrite: under the final policy nothing auto-plays, so
  there is no regain-resume left to harden — the wedge it treated
  is prevented by the intent model and the base-volume ramp.

### Policy as ruled (2026-12-07, his words in the log)

- Navigation interruptions: DUCK with a fade — "gradually lower
  the music volume over 0.5 seconds, let the nav prompt play,
  then ramp back to full volume when it ends." Duck level 20%.
- Other sources: PAUSE, also gradual — fade to zero over 0.5s,
  then pause; on manual resume, clean full volume (chosen over a
  fade-in: simpler, and the volume is restored before play()).
- Pause class NEVER auto-resumes (17:09): "if the user watched a
  video, music starting back up on its own afterward would be
  jarring." The asymmetry with the duck class is intentional:
  nav prompts are brief and expected mid-drive; content
  interruptions are a deliberate context switch.
- The 2026-11-27 spouse preference (pause, don't duck) is
  superseded for navigation by the fade-duck ruling and survives
  in stronger form for content: pause and stay paused.

### Verification

- `npx tsc --noEmit` PASS (exit 0).
- `npx expo export --platform android` PASS.
- `npx eslint` on all eight touched files: 6 errors, every one
  the codebase's established React Compiler pattern family on
  UNTouched lines (radio.tsx fetch-in-effect; player-content.tsx
  impure-render + two setState-in-effect in the pre-existing
  effects; queue-content.tsx the same two recorded in every prior
  section). playback-service.ts, playback-intent.ts, playback.ts,
  sleep-timer.ts, and mini-player.tsx are clean. No new error
  kinds, none on changed lines.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed. Audio
  behavior is only provable on his device: the two confirmations
  that matter are (1) a video now fades the music out and it
  stays down until he presses play, and (2) a nav prompt fades
  the music to a murmur and back.

## Albums is its own screen, A–Z by default, header wears his logo (2026-12-07, late)

Three rulings from DeGarrius's first install of the current build,
all shipped in one JS-only batch:

### 1. Home and Albums are different screens

- The drawer's Albums entry pointed at '/' (Home), a leftover from
  the Home rewrite — so "Albums" and "Home" were the same place.
  New dedicated screen **`src/app/albums.tsx`**, registered in the
  Stack in `_layout.tsx`; the drawer entry now routes to
  '/albums'. Home (`index.tsx`) is untouched functionally.
- The screen is the full-library 2-column AlbumCard grid,
  UNCAPPED, on the album-paging helpers: native-order sorts page
  incrementally (Recently Added's refs/run-id pattern), flipped
  sorts load the complete set and reverse, random is a single
  reshuffled fetch.
- Drawer highlight follows: Albums lights on '/albums' only. The
  old `opt.route !== '/'` special case in app-drawer.tsx is gone —
  no option points at '/', so Home lights nothing by plain exact
  match, as do detail/unlisted routes (unchanged behavior).

### 2. Albums default sort: alphabetical A–Z

- The retired Home sort control returns, on the screen it belongs
  to: a header button (ArrowUpDown + the active sort's short
  label) opening a Vinyl-styled bottom sheet — Date added newest /
  oldest, Name A–Z / Z–A, Random (with an honest hint that random
  is one shuffled batch, refresh reshuffles).
- DEFAULT on first open: **Name A–Z** (getAlbumList
  alphabeticalByName, the server's native ascending order). His
  ruling, 2026-12-07.
- Sort plumbing lives in `src/services/album-paging.ts`:
  `AlbumSortMode`, `nativeListType`, `isNativeOrderSort` (type
  predicate), and `fetchAlbumsSorted` for the non-pageable modes.
- Persistence: the app HAS a prefs pattern, so it is used —
  `albumsSort` added to `services/prefs.ts` (AsyncStorage,
  default 'name-asc'). The screen reads prefs before its first
  fetch (sort state stays null until prefs resolve, so no
  default-order flash) and writes on every sheet choice.

### 3. Top icon = his logo, and it goes Home

- `src/components/screen-header.tsx`: the VinylDisc beside the
  header buttons is replaced by **`assets/images/logo-glow.png`**
  (his CPR mark with the amber glow) in a Pressable that navigates
  to '/' from anywhere (no-op when already Home). Header behavior
  otherwise identical (title, back chevron + hamburger on detail
  screens, right slot).
- Asset choice: logo-glow.png as specified. Its alpha never
  exceeds ~128 and the mark's strong core occupies the middle
  ~2/3 of the frame (rest is fading glow), so the box renders at
  30px — a touch larger than the 22px disc it replaced — for the
  mark to read at the same weight. splash-icon.png (mark padded
  to ~74% of frame, built for splash presentation) was the
  fallback and was not needed.
- VinylDisc is NOT deleted: it still renders on the connect
  screen, the drawer footer, and the profile screen. Only the
  header usage changed.

### Verification

- `npx tsc --noEmit` PASS (exit 0). One fix along the way:
  `isNativeOrderSort` had to be a type predicate for the
  non-pageable branch to narrow to `fetchAlbumsSorted`'s
  parameter type.
- `npx expo export --platform android` PASS.
- `npx eslint` on all six touched files: 1 error, in albums.tsx —
  the codebase's established fetch-in-effect React Compiler
  pattern, byte-for-byte the same shape (and rule) as
  recently-added.tsx's original code, which the task pointed at
  as the pattern to follow. The other five files are clean. No
  new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed.

## All track sections are carousels + album size is a setting (2026-12-07, night)

Two rulings from his screen recording of the new Home, plus an
amendment that landed mid-batch.

### 1. Every track section is the carousel now

- `MostPlayedCarousel` is generalized into ONE shared
  `TrackCarousel` in `components/home-sections.tsx`; `app/index.tsx`
  routes every `kind === 'tracks'` section to it (Continue track
  listening, Favorite tracks, Most Played). The old square-card
  `TrackSectionRow`/`TrackCard` are deleted (Home was their only
  consumer). Pages of up to 5 SongRows, tap plays in full section
  context, amber dots; ≤5 songs render as one static page (no
  list, no dots, no clones).
- PAGING FIX: his recording showed pages free-scrolling and
  bleeding into each other. Root cause: pages were
  `windowWidth - 24` wide, but `pagingEnabled` snaps in whole
  VIEWPORT widths — each page settled 24dp further off than the
  last, and `onMomentumScrollEnd`'s offset math (dividing by the
  page width) disagreed with where the list actually settled.
  Pages are now exactly the viewport width with the 12dp Home
  inset as padding INSIDE the page, so snap points, getItemLayout
  offsets, and the clone-jump math all agree. Clone wrap pattern
  unchanged (silent un-animated jump on settle).

### 2. Album size is a SETTING, default large

- His ruling: album cards were too small/congested for his
  fingers; amended same evening — size must be a setting, not a
  hard change ("some people may like the smaller layout").
- `services/prefs.ts`: new `albumSize: 'large' | 'compact'`,
  DEFAULT 'large'. 'compact' is exactly the pre-batch sizing.
- IMPORTANT mechanism note: prefs were one-shot snapshots
  (loadPrefs into local state) — NOT reactive. `setPref` now
  notifies subscribers and prefs.ts exports `usePrefs()`, a hook
  that loads once and tracks every change. Consumers of the size
  use the hook, so flipping the setting re-renders every mounted
  list live, no restart.
- Sizing math lives in ONE place (`components/library-ui.tsx`):
  `albumRowCardWidth(windowWidth, size, rowPadding)` — compact:
  `max(84, floor(w/3) - 24)` (~3 across, unchanged); large:
  `(contentWidth - 2*12) / 2.25` ≈ 2.25 across (at 390pt wide:
  106 → 152dp on Home rows, 106 → 155dp on Artists rows).
  `ALBUM_GRID_METRICS` — compact {padding 12, gap 12}, large
  {padding 8, gap 8}; grid card art at 390pt: ~177 → ~183dp per
  card, still 2 columns everywhere. AlbumCard's own title/artist
  text rides up in large (14→15 / 12→13), keyed off the pref
  inside AlbumCard itself.
- Surfaces wired: Home album rows (useCardWidth), Artists
  expanded-artist rows, and the 2-column grids in albums.tsx,
  recently-added.tsx, section/[key].tsx. NOT touched (per brief):
  artist circles, track rows, player art.
- Settings screen: new "Display" section with an "Album size"
  two-option segmented control (Large / Compact), matching the
  screen's existing row/section patterns.

### Verification

- `npx tsc --noEmit` PASS (exit 0).
- `npx expo export --platform android` PASS (7.2MB bundle).
- `npx eslint` on all nine touched files: 5 errors, ALL the
  codebase's established fetch-in-effect React Compiler pattern
  (`react-hooks/set-state-in-effect`) on untouched original
  effect lines in albums/artists/index/recently-added/section.
  prefs.ts, library-ui.tsx, home-sections.tsx, settings.tsx are
  clean. No new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed.

## Artist detail screen — the /artists placeholder is retired (2026-12-07, night)

Device report from DeGarrius: tapping an artist anywhere (Search,
Home circles, section lists) landed on /artists — the full artist
list. He was right: there was NO artist detail route; the list
route was a placeholder shortcut from the original build ("there
is no artist detail route; the Artists screen expands an artist's
albums inline" was the honest note at the time). The inline
expand on the Artists screen was the only artist surface. Now
there is a real one.

### The screen — src/app/artist/[id].tsx (new, Stack-registered)

Mirrors the album detail screen's structure (ScreenHeader with
back + hamburger + logo, transparent root over the shared theme
background, same loading/error/no-session states):

- **Header:** artist image as a 200px circle with the theme's
  card border. Source order: the artist's coverArt via
  getCoverArt → a dedicated artist image from getArtistInfo2
  (new wrapper, failures swallowed to undefined) → the monogram
  circle treatment used everywhere else (amber letter on
  backgroundSelected). Name, then a meta line: album count from
  the fetched albums; song count from the payload's songCount
  when present, else the sum of album songCounts when every
  album carries one, else omitted — never invented.
- **Top songs (5):** resolution order in code — (1) the
  server's getTopSongs (new wrapper in subsonic.ts; the
  endpoint is keyed by artist NAME); on error or empty,
  (2) songs gathered from all the artist's albums (parallel
  getAlbum calls, the continue-albums pattern) ranked by the
  playCount Navidrome carries on its song payloads — the Song
  type gained the OpenSubsonic playCount/played fields for
  this; (3) if no song anywhere carries a play count, the
  first track (disc/track order) of each of the most recent
  albums (year desc, server order breaks ties), filling from
  the newest album's remaining tracks when the artist has
  fewer than five albums. Rows are the shared SongRow; a tap
  plays in the context of the five. If nothing derives, the
  section renders NOTHING — no empty header.
- **Albums:** ALL of the artist's albums as the standard
  2-column AlbumCard grid (albumSize pref spacing via
  ALBUM_GRID_METRICS, same as the Albums screen and section
  lists) inside the same FlatList, header on top. Grid chosen
  over the Artists screen's horizontal row: his library has
  16- and 39-album artists, and a grid is how a full catalog
  stays browsable; the row remains the expanded-preview
  pattern on the Artists screen itself. Album tap → album
  detail, as everywhere.

### Taps rewired (every '/artists' push with an artist context)

- **Search** (search.tsx ArtistResultRow) → /artist/[id].
- **Home artist circles** (home-sections.tsx ArtistCircle —
  favorite / random / last played artists) → /artist/[id]
  when the entry has a real server id.
- **Section full lists** (section/[key].tsx ArtistRow) →
  same; its stale "no artist detail route" header comment
  updated.
- **Last-played name-matching wrinkle, handled as specified:**
  lastPlayedArtists mints synthetic `name:<name>` ids for
  history names that match nothing in the server index. A new
  `artistHasServerId` helper in services/home-sections.ts
  (next to the minting) gates the two surfaces above: matched
  entries open the detail route with the real id; unmatched
  entries keep their exact old behavior (tap → /artists,
  monogram render) — no id is faked for them.
- **'/artists' remains** only where it means "the list": the
  drawer entry (app-drawer.tsx, untouched) and the two
  name-only fallbacks above.

### Artists screen — tap/expand split

- artists.tsx: the single row Pressable that expanded on tap
  is split — the row BODY (avatar + name/count) is its own
  Pressable navigating to /artist/[id]; the chevron is a
  separate Pressable (with hitSlop) that owns expand/collapse.
  The expanded horizontal album row below (the 2026-11-28
  fixed-size swipe row) is untouched.

### Files

Created: src/app/artist/[id].tsx. Changed: src/lib/subsonic.ts
(getArtist full-payload wrapper alongside the existing
getArtistAlbums, getTopSongs, getArtistInfoImageUrl, Song
playCount/played, Artist songCount), src/services/
home-sections.ts (artistHasServerId), src/app/_layout.tsx
(Stack registration after album/[id]), src/app/search.tsx,
src/components/home-sections.tsx, src/app/section/[key].tsx,
src/app/artists.tsx. android/, plugins/, patches/,
package.json, app.json untouched; no new dependencies.

### Verification

- `npx tsc --noEmit` PASS (exit 0).
- `npx expo export --platform android` PASS.
- `npx eslint` on all eight touched files: 3 errors — exactly
  the pre-change baseline (verified before editing): the
  codebase's established react-hooks/set-state-in-effect
  pattern on untouched original lines in search.tsx,
  section/[key].tsx, and artists.tsx. The new screen,
  subsonic.ts, both home-sections files, and _layout.tsx are
  clean. No new error kinds.
- JS-only — no prebuild needed. On-device feel (as always)
  is his to verdict.

## "It paused when I came back to the app" — investigated; journal added; one latent hole closed (2026-12-07, late)

His report, with a screen recording (20:46, on the build that
includes the evening's interruption rework): music playing, he
switches to the Videos (gallery) app and plays an Instagram
reel; per his report the music continued throughout the video,
and when he switched back to Scraftie the music PAUSED —
"when I get back to the music app, it pauses???"

### What the recording actually shows

The player sheet bookends the recording. First frame: H.E.R.
"Damage" PLAYING at 0:43 of 2:56, status clock 8:43. Last
frame, back in Scraftie: same track PAUSED at 0:45, clock 8:47.
The engine advanced exactly 2 seconds across the whole
excursion. Had it played throughout, the position would have
advanced by the excursion's length — and on the clock's own
telling (up to ~4 minutes) a 2:56 track would have ENDED and
the shuffled queue moved on. It didn't. The pause executed
~2 seconds in — the moment the video took focus (the 0.5s fade
plus reaction time) — and then held, per the 17:09 ruling that
the pause class never auto-resumes. The pause was DISCOVERED
on return, not caused by it. What he heard "throughout" was
most plausibly the fade-out tail under the reel's first second
plus the reel's own audio (a speech reel with a music bed);
the recording's status bar shows the paused indicator while
the video is still on screen.

### Every pause path in the app (enumerated from the code)

`TrackPlayer.pause()` exists at exactly two sites:
1. playback-service.ts `fadeOutAndPause()` — reached ONLY from
   the RemoteDuck handler's permanent and pause-class branches,
   i.e. only on a focus LOSS event, at its arrival.
2. playback-intent.ts `userPause()` — reached from the
   RemotePause remote event, the three UI play/pause toggles,
   and the sleep timer. All deliberate.
(`TrackPlayer.stop()` exists only behind RemoteStop.)
There are NO React Native AppState listeners anywhere in the
app, no PlaybackState subscription issues commands (the hooks
only read state for icons), and no component pauses on mount
or focus. A focus GAIN ({ paused: false }) in the handler can
only consume a pause-class tail, end a duck (ramp UP), or begin
a duck (ramp, no pause) — it structurally cannot pause, and
foregrounding the app runs no playback code at all.

CONCLUSION: on this evidence the build did what his policy
says — the video's focus grab faded the music out and paused
it at the video's start, and it stayed paused because he ruled
that it should. Confidence: high that no return-triggered
pause exists in this code (proven by enumeration); the one
thing code inspection cannot settle is which class the gallery
player's request arrived as (transient vs permanent) and how
the sequence felt from the driver's seat. That is exactly what
the new journal (below) records from now on.

### Latent hole found during the hunt — FIXED

Interleaving: pause-class loss starts fadeOutAndPause (intent
converted to 'paused' immediately, pause lands ~500ms later).
A PERMANENT loss landing inside that window read intent, saw
'paused', and took the "already paused" path — whose
cancelVolumeRamp() supersedes the in-flight fade, settling it
false, so its pause NEVER fires. Result would have been: full
volume, still playing, after a permanent loss, with intent
claiming 'paused'. Not this report's mechanism (no permanent
event is needed to explain it, and the observed pause DID
land), but a real self-consistency break of exactly the class
this item keeps producing. Fix: the service tracks
`fadePauseInFlight`; the permanent branch treats an in-flight
fade as playing and runs fadeOutAndPause itself (its ramp
supersedes the old one, which steps aside — exactly one pause
lands). Pause-class-over-permanent and pause-class-over-
pause-class interleavings were already sound and are unchanged.

### Diagnostics journal (new)

- **`src/services/playback-journal.ts`:** AsyncStorage-backed
  ring buffer, last 50 entries { t, kind, detail }, writes
  serialized through a promise chain, imports nothing but
  AsyncStorage so the headless service can use it. Kinds:
  duck-event (payload + handler state at arrival), handler
  (branch classification), intent transitions, ramp
  start/complete/superseded, pause-issued / play-issued
  (interruption vs deliberate), watchdog, remote-stop,
  app-state (foreground/background — recorded ONLY, never
  acted on).
- **Instrumentation:** playback-intent journals intent
  changes (on change only), ramp lifecycle, and deliberate
  play/pause issuance; playback-service journals every
  RemoteDuck, its branch decisions, its fade-out pause, the
  duck watchdog, and AppState transitions.
- **Settings:** new "Playback diagnostics" section — the
  journal as selectable text in a bounded scroll box, plus
  "Clear diagnostics". (Settings content is now wrapped in a
  ScrollView so the section is reachable on any screen size;
  no visual change otherwise.) If a sequence like this recurs,
  he can copy the journal out and the events will say what
  actually happened, in order, with timestamps.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS (7.3MB bundle).
- `npx eslint` on the four touched files (playback-service,
  playback-intent, playback-journal, settings): CLEAN — the
  pre-change baseline for the three existing files was also
  clean, so no new error kinds.
- JS-only: android/, plugins/, patches/, package.json,
  app.json untouched; no new dependencies; no prebuild needed.
- Policy unchanged: nav duck 20% with auto-restore, pause
  class fades out and never auto-resumes, permanent loss
  fades out and stays.

## "It paused when I came back" — REOPENED and fixed at the root: JS timers freeze in the background (2026-12-07, night)

The section above concluded the pause had landed when the video
took focus and was merely discovered on return. THE USER
CORRECTED THAT READING, and he was right (see BACKLOG item 3,
"CORRECTION" addendum): the recording's first song (Destiny) sat
at 0:13, he skipped to Rain (0:00), was away ~13 seconds, and
Rain stood at 0:13 PAUSED on return — two different songs at the
same mark, a coincidence that manufactured the earlier "position
never advanced" conclusion. Rain advanced the full 13 seconds:
the music genuinely played through the video, and the pause
executed on foregrounding. This section supersedes the forensic
conclusion above (the pause-path enumeration and the latent-hole
fix in that section stand and are unchanged).

### The mechanism (verified in the installed native source)

- React Native 0.88.1's JavaTimerManager.kt drives EVERY JS
  timer from a Choreographer frame callback (TimerFrameCallback,
  posted as TIMERS_EVENTS). onHostPause() removes that callback;
  TimerFrameCallback.doFrame also returns immediately while
  `isPaused && !isRunningTasks`. A headless task start re-posts
  the callback, and onHeadlessJsTaskFinish removes it again once
  no tasks are active.
- So the incident ran: video takes focus → RNTP delivers
  RemoteDuck as a headless task (callback re-posted, handler
  runs) → the pause-class branch calls fadeOutAndPause(), whose
  ONLY deferral is `await rampVolumeTo(0, 1)` — a setInterval
  promise in playback-intent. Event delivery returns, the
  headless task finishes, the frame callback is removed, and the
  interval freezes near its first step (before any audible
  volume change: setVolume is only called from interval ticks).
  The host stays paused for the whole excursion, so the music
  plays at full volume. On return, onHostResume re-posts the
  callback, the interval runs its remaining ~500ms of steps, the
  ramp resolves, and TrackPlayer.pause() lands — the pause
  executes at return, ~13s late.
- Ruled out from the code: (a) module-instance divergence —
  index.ts registers the service once at the true entry; in a
  foreground-launched process (this incident) the service and
  the UI share one React instance and one copy of
  playback-intent's state. Divergence is possible only on a cold
  headless start, where no UI copy exists yet. (b) Other
  deferrals in the loss path — there are none: neither loss
  branch awaits getPlaybackState/getActiveTrack or anything
  else before the ramp; the ramp was the sole gate.

### The fix (playback-service.ts, playback-intent.ts)

- **Backgrounded loss = immediate pause.** fadeOutAndPause now
  checks AppState first: if the app is not foreground-active,
  it cancels any ramp, pauses immediately, and restores the
  volume bookkeeping — no fade. The 0.5s fade is a foreground
  courtesy and may never delay a pause past the loss. This is
  the normal interruption case anyway: a loss almost always
  arrives with another app in front.
- **Foreground loss = fade, but never gated on the ramp alone.**
  The ramp is raced against a hard deadline (VOLUME_FADE_MS +
  250ms); if the deadline wins (timers throttled, or the user
  backgrounded mid-fade and both timers froze), the pause issues
  from the deadline instead. A superseded ramp still stands the
  pause down exactly as before (user pressed play = user owns
  the player). Physical floor, stated honestly: if the app is
  backgrounded mid-fade, no JS can run until the next headless
  task or foregrounding, so that pause lands then — but the
  volume is already partway down, and the journal shows the gap.
- **Duck levels snap when backgrounded.** New
  fadeOrSnapVolumeTo (service) + snapVolumeTo (intent): duck
  begin, duck end, and the duck watchdog now fade in the
  foreground and set the level immediately when backgrounded —
  the same frozen timer would otherwise have left a nav prompt
  playing over full-volume music and the restore equally late.
- **fadePauseInFlight generation guard:** a superseded
  fadeOutAndPause's finally no longer clears the flag out from
  under its replacement (permanent-over-pause-class interleave).
  The previous round's permanent-mid-fade fix is preserved and
  re-verified in the new shape: the permanent branch still
  treats an in-flight fade as playing and runs its own
  fadeOutAndPause, and exactly one pause lands.
- Policy untouched: nav duck 20% + auto-restore, pause class
  never auto-resumes, permanent stays, a gain never pauses.

### Journal: now proves lateness instead of suggesting it

- Entries are stamped with Date.now() AT CALL TIME (previously
  stamped inside the AsyncStorage write chain, which could lag
  the event by seconds in exactly the conditions being
  diagnosed).
- Each loss stamps lastLossAt; every pause-issued entry now
  carries its path and elapsed time ("immediate — app
  backgrounded, fade skipped; 12ms after loss" / "after
  fade-out; 498ms after loss" / "fade deadline — ramp still in
  flight; …ms after loss"). A new 'fade-out' entry records the
  AppState seen at fade start, and 'volume-snap' entries record
  backgrounded level changes. On a recurrence, the journal shows
  loss-arrival → fade/ramp lifecycle → pause-issued as a
  timestamped chain; a late pause is a visible gap with a named
  path, not a theory.

### Files

- `src/services/playback-service.ts` — fadeOutAndPause rework,
  fadeOrSnapVolumeTo, lastLossAt, duck/watchdog call sites,
  header documentation (FROZEN TIMERS section).
- `src/services/playback-intent.ts` — snapVolumeTo; ramp header
  now documents the background-freeze hazard.
- `src/services/playback-journal.ts` — call-time stamps; header
  corrected to the true timeline.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the three touched files: CLEAN (baseline was
  clean; no new error kinds).
- JS-only: android/, plugins/, patches/, package.json,
  app.json untouched; no new dependencies; no prebuild needed.
- Awaiting his device verdict: repeat the video test — the
  music should now stop within a breath of the video starting
  (not after the video, not on return), and stay stopped.

## 2026-12-07 (late) — Diagnostics export + Advanced settings placement
- Settings → Playback diagnostics gained an **Export diagnostics** action beside Clear
  (his ask: the logs as an actual file — "this is an application that provides
  transparency"). It writes the journal to `scraftie-diagnostics-<YYYYMMDD-HHmm>.txt`
  in the cache directory and offers it through the system share sheet (save to
  Downloads, send it, open in any text viewer). Path used: expo-file-system/legacy
  `writeAsStringAsync` (the downloads service's module/pattern) + React Native's
  built-in `Share.share({ url })` — package.json has expo-file-system but NO
  expo-sharing and no react-native-share, and no dependencies were added. Exported
  text = a small header (app version from `Constants.expoConfig.version`, the same
  source the About section uses; export timestamp; entry count) + `formatJournal`
  output unchanged, via a new `formatJournalExport` in playback-journal.ts. Empty
  journal: the row is disabled/dimmed with "Nothing to export yet — the journal is
  empty." The in-app viewer and Clear are unchanged.
- Placement (his direction, same evening): the diagnostics block MOVED from directly
  after "Playback & downloads" to the bottom of Settings, grouped under a new
  **"Advanced settings"** section heading (after Theme, before About). No literal
  "Advanced Settings" heading existed anywhere in the app before this; the anchor
  chosen is the bottom-of-screen advanced area, so the block now sits under that
  heading with its intro text, viewer, Export, and Clear intact.
- Verified: `npx tsc --noEmit` PASS; `npx eslint` on settings.tsx +
  playback-journal.ts CLEAN; `npx expo export --platform android` PASS. JS-only:
  android/, plugins/, patches/, package.json, app.json untouched.

## Player design gaps vs Symfonium — slide-to-skip, previous=restart, shuffle/repeat audit (2026-12-07, night)

Three design gaps he filed after comparing the player against Symfonium (his
reference), plus a same-evening amendment: item 3's "add shuffle/repeat to the
mini player and queue pinned bar" was WITHDRAWN by him minutes later ("Nix
that, yes I do [have them], I just saw the buttons at the bottom") — so no
controls were added anywhere; item 3 shipped as audit-only.

### 1. Swipe-to-skip is now a real slide (player-sheet.tsx + player-content.tsx)

- Before: the art pan was a threshold trigger — pass 48px and the track swapped
  instantly. Now the art is a three-panel strip (previous / current / next)
  rendered by PlayerContent inside a clipped viewport; the strip follows the
  finger 1:1 via a new `artSlideX` shared value owned by player-sheet.tsx, so
  the neighbor's art is visible sliding in as you drag. Release past
  SHEET_TUNING.artSkipDistance (48px, unchanged) animates the remaining stride
  (withTiming, new `artSlideDuration: 200`) and only then fires the skip; below
  threshold it springs back. When the skip lands, PlayerContent's queue refresh
  re-derives the panels around the new index and resets artSlideX to 0 in the
  same commit — the panel that slid in IS the panel now centered, so there is
  no visible jump.
- Boundaries: player-sheet tracks hasPrev/hasNext shared values (refreshed on
  mount + every PlaybackActiveTrackChanged from queue + active index +
  repeat mode; repeat-queue counts as wrapping at both ends, mirroring the raw
  skip). Dragging toward a missing neighbor rubber-bands at
  `artBoundaryResistance: 0.3` and can never commit — no void, no silent wrap.
- The Gesture.Race arbitration is unchanged in spirit (horizontal slide pan vs
  vertical sheet-drag pan, first axis to activate wins); a cancelled slide pan
  springs the strip home in onFinalize (guarded by an artSkipCommitted flag so
  a committed release's completion animation is never fought).
- The sliding unit is the ARTWORK ONLY. The title/artist block lives in the
  ScrollView below the header zone — a different container whose
  space-between layout (the 2026-11-28 dead-space fix) the slide cannot join
  without tearing it — so metadata stays put and updates on track change, as
  before. The art-size formula is now one shared helper, `playerArtSize()`
  exported from player-content.tsx, used by both the render and the sheet's
  stride math.
- The art swipe keeps the RAW skipToPrevious/skipToNext: it is a track-change
  gesture whose slide commits to an actual track change. The restart rule
  (below) is a button/remote behavior and is deliberately not routed through
  it — a "restart" outcome would leave the slid-in panel stranded with no
  track change to settle it.

### 2. Previous = restart, the standard rule (one shared helper)

- `skipPreviousOrRestart()` in services/playback-intent.ts (dependency-light,
  TrackPlayer-only, so the headless service can use it): position > 3s
  (PREVIOUS_RESTART_THRESHOLD_S) → seekTo(0); otherwise skipToPrevious. If
  progress is unreadable it falls through to a plain previous.
- Wired to: the player transport's previous button (player-content goPrev)
  and the headset/lock-screen RemotePrevious event (playback-service).
- The mini player and the queue sheet's pinned bar have NO previous control
  today (play/pause + next only), so there was nothing to wire on those
  surfaces — noted so a future reader doesn't hunt for it.

### 3. Shuffle/repeat audit (full player) — functional, with a state-sync defect fixed

- AUDIT: both are genuinely implemented, not placeholders. Repeat cycles
  TrackPlayer's RepeatMode Off → Queue → Track (amber / Repeat1 icon states).
  Shuffle is services/playback.setQueueShuffle: snapshots the upcoming ids,
  Fisher-Yates permutes them via TrackPlayer.move, restores the snapshot on
  off; the active track never moves.
- HALF-WIRING FOUND: shuffle/repeat display state was cold local useState on
  BOTH surfaces (player-content, queue-content), re-read only once on mount
  and never synced. Toggling shuffle in the queue header left the player
  showing "off" while the queue was shuffled — and pressing it there called
  setQueueShuffle(true) again, taking a NEW snapshot of the already-shuffled
  order and destroying the original order for good. Also, playback.ts's
  upcomingSnapshot survived playSongs() queue replacement, so
  isShuffleSnapshotActive() lied about fresh queues.
- FIXES (minimal): both surfaces now re-read getRepeatMode() +
  isShuffleSnapshotActive() inside their existing refresh() (mount + every
  track change), and both shuffle toggles set their display state from
  isShuffleSnapshotActive() after the await — showing what the engine did,
  including the honest "not enough upcoming tracks" case (player flashes a
  notice). playSongs() clears upcomingSnapshot when replacing the queue.
  Sources of truth unchanged: TrackPlayer for repeat, the snapshot for
  shuffle.

### Files

- `src/components/player-sheet.tsx` — slide pan (onUpdate/onEnd/onFinalize),
  artSlideX + boundary shared values + refreshArtBounds, SHEET_TUNING
  additions (artSlideDuration, artBoundaryResistance), artSlideX prop.
- `src/components/player-content.tsx` — three-panel sliding art strip,
  playerArtSize() shared helper, queueTracks state + refresh re-reads and
  slide reset, goPrev → skipPreviousOrRestart, toggleShuffle re-sync.
- `src/components/queue-content.tsx` — refresh re-reads + toggle re-sync
  (audit fix only; no controls added or moved).
- `src/services/playback-intent.ts` — skipPreviousOrRestart +
  PREVIOUS_RESTART_THRESHOLD_S.
- `src/services/playback-service.ts` — RemotePrevious → skipPreviousOrRestart.
- `src/services/playback.ts` — playSongs clears the stale shuffle snapshot.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS (7.3MB Hermes bundle).
- `npx eslint` on all six touched files: 10 errors, all in the three
  component files, all pre-existing KINDS — react-hooks/purity (Date.now,
  pre-existing lines), react-hooks/set-state-in-effect (the established
  fetch-in-effect pattern), react-hooks/immutability (the React Compiler
  lint flagging standard Reanimated shared-value writes; it fires on
  untouched original code too, e.g. queueY.value writes in the queue
  dismiss pan). The three service files are clean. No new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json untouched;
  no new dependencies; no prebuild needed.
- Awaiting his device verdict: the slide feel (stride + 200ms completion),
  boundary rubber-band, and previous-restart at >3s.

## Queue drag-reorder defects — ghosting + counter/highlight desync (2026-12-08)

From his screen recording of the current build (he installed first, so this
was live behavior): drag-reorder WORKED (order changed, playback never
interrupted) but (1) the dragged row ghosted — overlapping, doubled text,
neighbors not cleanly opening a slot; (2) after dragging MOTTO above the
playing HOPE, the header counter flipped between "1 of 13" and "2 of 13"
and the amber current-track highlight landed inconsistently. Both fixed in
`src/components/queue-content.tsx` only.

### 1. Ghosting — root causes (verified against the installed library source)

- **No `renderPlaceholder` was passed.** In react-native-draggable-flatlist
  4.0.x, `PlaceholderItem` is only MOUNTED when the prop exists
  (`props.renderPlaceholder && <PlaceholderItem/>` in DraggableFlatList.js) —
  so during a drag there was no slot view in the tree at all: the vacated
  position had no visual definition, just transparent space (the queue
  container is `backgroundColor: 'transparent'` and both the library cell
  wrapper and ScaleDecorator are transparent).
- **The dragged card had no single opaque surface of its own.** Its
  background came from the row variants, and the current-track variant is
  `Vinyl.amberWash` = rgba(245,165,36,0.14) — a translucent wash. With the
  ScaleDecorator inflating the active cell to a 1.1× scale beyond its
  measured cell, overlaps with the translucent current row (and content
  beneath it) read as two rows' text showing through each other.
- FIX: `renderPlaceholder` now renders a quiet, empty slot with the row's
  exact footprint (marginHorizontal 12 / marginVertical 3 / radius 12,
  solid `backgroundElement`, 1px `Vinyl.border`, opacity 0.55, NO content).
  `rowDragging` is now a single opaque elevated card: solid
  `backgroundSelected` composing AFTER `rowCurrent` so it always wins over
  the wash, explicit `opacity: 1`, elevation 8, shadowOffset {0,4} /
  0.45 / radius 8. ScaleDecorator's scale gentled to 1.05. Neighbors'
  shift-aside is the library's spring translate off cell measurements —
  with a real placeholder marking the slot, the gap now reads correctly.

### 2. Counter/highlight desync — root cause

Two sources of truth updated in interleaved order. `onDragEnd` immediately
did `setTracks(newData)` (the FINAL order) while `activeIndex` state was
still the PRE-drag value — so for a window the highlight sat on whatever
row now occupied the old index (MOTTO, after it was dragged above HOPE)
and the counter showed the old position against the new order. Then the
awaited sequence of `TrackPlayer.move()` calls fired
`PlaybackActiveTrackChanged` (the playing track's INDEX changes when a
track crosses it), and the event-driven `refresh()` published
intermediate engine queue/index pairs against the already-final local
array — the counter flapped "1 of 13" ↔ "2 of 13" and the highlight
wandered until the last refresh landed.

FIX — one source of truth, frozen during drag:
- New `dragBusyRef`: set in the list's `onDragBegin`, cleared only after
  the move sequence settles. While set, `refresh()` is a no-op (checked
  both before and after its async reads, so a read that was in flight
  when the drag began can't publish either). The header counter and the
  highlight therefore stay on pre-drag truth for the whole drag+settle.
- `onDragEnd` no longer calls `setTracks(newData)`. It applies the
  `TrackPlayer.move()` sequence (in a try/finally), then unfreezes and
  runs ONE `refresh()`. (The library holds the dropped cell at its
  landing spot until the data changes, so there is no snap-back while
  the moves land — typically a single move for a one-row drag.)
- `refresh()` now derives the position from IDENTITY: it reads
  `getQueue()` + `getActiveTrack()` + `getActiveTrackIndex()` together,
  and computes the index by matching the active track's ID against the
  freshly read order — trusting the engine index only when it points at
  that same ID (which also keeps duplicate copies of a song
  distinguishable). That one derivation feeds the header counter, the
  row highlight, and the remaining-runtime math. The pinned mini bar
  already keys off `useActiveTrack()` directly — same identity.
- All settle-path calls are reads only (`getQueue`, `getActiveTrack`,
  `move` itself never touches the playing track's playback) — a reorder
  still cannot interrupt playback, and if a move fails the final refresh
  shows the engine's actual order (self-healing).
- `onDragBegin` also closes any open row menu (`setMenuFor(null)`) so a
  menu can't travel with a dragged cell or distort its measured height.

Untouched, per the 2026-12-07 fix: long-press ANYWHERE on the row starts
the drag (handle Pressable 120ms, row-main Pressable 200ms), a plain tap
still skips to the track, tap targets and the grip-as-cue are unchanged.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on queue-content.tsx: 1 error — `react-hooks/purity`
  (Date.now in render, the endTime line), PRE-EXISTING on untouched code
  and the same kind previously recorded for this file. No new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild needed.
- Awaiting his device verdict: drag feel (placeholder slot + gentler
  scale) and the counter/highlight holding steady through a reorder.

## Slide rework — the FRAME moves (full-surface panels), exactly-once commit, queue raise from the whole card (2026-12-08)

His verdict on the 2026-12-07 slide, from a side-by-side recording against
Symfonium: "The transition is wrong... It's transitioning within the frame,
when I want the frame to move itself to the next song." Correct: only the
artwork slid; the title/artist teleported (they lived in the ScrollView) and
the tint never moved. The artwork-only sliding unit — flagged as a judgment
call in the previous round — is superseded. Two more rulings landed in the
same batch: queue raise by swiping up anywhere on the player (Symfonium),
not just the grab strip; and an exactly-once audit after his recording
showed the counter advancing 2→3→4 in about a second.

### 1. The sliding unit is the complete frame (player-content.tsx)

- Each of the three panels (previous / current / next) is now a complete,
  FULL SHEET-WIDTH track surface: artwork + title + artist + album, fully
  formed from the queue data before it arrives. When the slide settles, the
  visible panel IS the new track — the metadata moved out of the ScrollView
  into the panels, so nothing swaps content after the settle.
- The tint travels as a second strip moving in lockstep: a full-height,
  absolute tint strip behind ALL content, one full-width panel per track,
  each carrying that track's own art-sampled tint plus the shared scrim.
  Both strips share ONE animated transform (translateX = artSlideX −
  sheetWidth), so tint, art, and text move as a single surface, edge to
  edge, with no static themed margin showing between panels mid-slide.
  Panel tints are sampled per artwork URI (getColors, cached; a requested-
  set ref keeps each URI to one in-flight sample) whenever the queue window
  re-derives; the center panel falls back to the active track's tint, the
  sides to the base background, until their sample lands.
- The slide stride is now the sheet width (player-sheet.tsx: artStride =
  screenW; playerArtSize() now sizes only the artwork inside the panel).
- Chrome stays fixed, per the rule "if it identifies the track, it slides;
  if it operates the player, it stays": the waveform seekbar + format line,
  transport, action row, pill row (it hosts the Cast/overflow controls),
  and the queue grab strip do not move.
- Layout: the card replaces the old art block in the header zone; panel
  height = art + a fixed-height metadata block (PANEL_META_HEIGHT = 118 —
  title up to 2 lines with ellipsis, artist, album), so all panels share
  one height whatever the title lengths. The ScrollView keeps wave /
  transport / actions under the same flexGrow + space-between spread (the
  2026-11-28 dead-space fix), and the ~75px grab strip is untouched.

### 2. Exactly-once commit (player-sheet.tsx)

- Audit of the old path: the completion animation's callback was the only
  skip caller and was guarded by `finished`, but a NEW pan beginning during
  the 200ms settle could write artSlideX directly — cancelling the timing
  (callback fires unfinished, skip lost) — and then commit on its own
  release: one gesture's skip could be stolen or doubled depending on
  timing. There was no lock of any kind.
- Now: committing sets a new shared value, artSlideLocked, before the
  completion animation starts. The pan's onUpdate/onEnd/onFinalize all
  check it first — a gesture in flight during the settle writes nothing,
  springs nothing, commits nothing. The animation callback is the sole
  caller of the new commitArtSkip(), which fires exactly one raw skip.
- The lock releases when the skip is absorbed: PlayerContent's queue
  refresh (on PlaybackActiveTrackChanged) resets the offset and clears the
  lock in the same commit; player-sheet's own track-change listener clears
  it too. A 900ms safety release in commitArtSkip covers an engine no-op
  (track never changes) so the slide can never wedge locked — it is a
  no-op when the normal path already unlocked.

### 3. Queue raise from the whole card (player-sheet.tsx)

- The vertical pan raced against the slide on the card is now a combined
  pan (makeCardVerticalPan): one axis, two signs. Drag DOWN collapses the
  player to mini (playerCloseRatio / playerCloseVelocity, as before); drag
  UP drags the queue sheet 1:1 with the finger and commits open past
  queueOpenRatio / queueFlingVelocity — the grab strip's exact thresholds
  and behavior. Released short of either, both sheets spring back to the
  open-player rest position. The grab strip and the mini player's own
  swipe-up are unchanged; queue dismissal is unchanged.
- Arbitration rule: the card (art + metadata) lives in the header zone,
  OUTSIDE the ScrollView — touches there are claimed by the gesture race
  (horizontal slide vs vertical card pan, first activation wins), and the
  queue raise always wins its axis on that surface because nothing there
  scrolls. Touches inside the ScrollView (waveform, controls, expanded
  lyrics/sleep panels) belong to the scroll alone — the queue gesture is
  simply not attached there, which is the sheet's long-standing
  negotiation: gesture surfaces live outside the scroll.

### Files

- `src/components/player-sheet.tsx` — stride = sheet width, artSlideLocked
  + commitArtSkip (single skip entry, safety release), lock guards in the
  slide pan, makeCardVerticalPan replacing the down-only vertical in the
  card's race, artSlideLocked prop. Header pill row keeps the down-only
  sheet drag.
- `src/components/player-content.tsx` — full-frame rework: tint strip +
  card strip sharing one transform, per-panel art/title/artist/album,
  per-URI panel tint sampling, metadata out of the ScrollView, lock clear
  in the queue refresh, PANEL_META_HEIGHT.
- queue-content.tsx NOT touched (a concurrent agent owns the queue drag
  fix); nothing in this batch needed the queue data path — the card's
  up-pan writes the same queueY shared value and openQueue store action
  the grab strip already used.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on both touched files: 9 errors, all pre-existing KINDS —
  react-hooks/purity (Date.now initial state), react-hooks/set-state-in-
  effect (the established refresh-in-effect pattern), react-hooks/
  immutability (the React Compiler lint on standard Reanimated shared-
  value writes; it fires on untouched original code too, e.g. the queue
  dismiss pan's queueY writes). One flagged line is new (the lock clear
  beside the already-flagged offset reset) — same rule, same callback, no
  new error kinds.
- JS-only: android/, plugins/, patches/, package.json, app.json untouched;
  no new dependencies; no prebuild needed.
- Awaiting his device verdict: the frame-move feel, the tint traveling,
  one-swipe-one-skip under fast repeated swipes, and swipe-up-anywhere on
  the card raising the queue.

## Logo everywhere (2026-12-08)
His ruling (12:01): "my logo on every page that contains a home button, and the home page." Full top-area inventory and what was done on each surface:

| Surface | State |
|---|---|
| Home (src/app/index.tsx) | ALREADY PRESENT via ScreenHeader (title "Home"). Tap on Home itself is a NO-OP — ScreenHeader's goHome checks the pathname and does nothing on '/'; no scroll-to-top machinery invented. The pre-session restoring spinner has no header (transient state, nothing to brand). |
| Albums (albums.tsx) | Already present via ScreenHeader. Verified, not duplicated. |
| Artists (artists.tsx) | Already present via ScreenHeader. |
| Artist detail (artist/[id].tsx) | Already present via ScreenHeader. |
| Album detail (album/[id].tsx) | Already present via ScreenHeader. |
| Playlists (playlists.tsx) | Already present via ScreenHeader. |
| Playlist detail (playlist/[id].tsx) | Already present via ScreenHeader. |
| Radio (radio.tsx) | Already present via ScreenHeader. |
| Recently Played (recently-played.tsx) | Already present via ScreenHeader. |
| Recently Added (recently-added.tsx) | Already present via ScreenHeader. |
| Downloads (downloads.tsx) | Already present via ScreenHeader. |
| Search (search.tsx) | Already present via ScreenHeader (this is the screen in his circled screenshot — the blue blur there was the old logo-glow.png wiring, already replaced by the header fix). |
| Settings (settings.tsx) | Already present via ScreenHeader. |
| Profile (profile.tsx) | Already present via ScreenHeader. The VinylDisc in the body identity row is decorative content, not a header — left as is. |
| Section full lists (section/[key].tsx) | Already present via ScreenHeader (all three render branches). |
| Drawer (components/app-drawer.tsx) | ADDED. The footer brand row's generic VinylDisc is replaced by his logo (logo-header.png, 18px, untinted), and the row is now a Pressable: tap goes Home (via the drawer's existing go('/')) and closes the drawer. Placement judgment: NOT beside the profile — the header row already carries the amber avatar disc, and a second disc next to it would crowd the name/gear row; the footer brand row ("Your library, your server") is the drawer's natural brand spot. Route-following highlight untouched. |
| Connect screen (components/connect-form.tsx) | DELIBERATELY SKIPPED: pre-auth — there is no Home to go to before sign-in, and its centered VinylDisc brand block is the splash identity, not a header. |
| Player sheet pill row (components/player-content.tsx) | DELIBERATELY SKIPPED: pure player chrome ("Playing X of Y" pill + Cast + overflow), not a page header; a logo there would crowd the pill row and has no home-button role. |
| Queue sheet header (components/queue-content.tsx) | DELIBERATELY SKIPPED: sheet chrome and the drag-to-dismiss gesture zone, not a page top bar. |
| Mini player (components/mini-player.tsx) | DELIBERATELY SKIPPED: a playback bar (artwork + transport), not a header. |
| Route stubs (player.tsx, queue.tsx, notification.click.tsx) | No visible UI (they open sheets and replace to '/') — nothing to brand. |
| Stack header (_layout.tsx) | headerShown: false app-wide; all headers are the in-app ScreenHeader. |

COLOR RULE (his amendment, 2026-12-08 12:01): the logo is NEVER tinted. The white in logo-header.png is the mark's own color for dark themes. Assets for the THEMES BUILDER: white variant = `assets/images/logo-header.png`; black variant (same geometry, black fill) = `assets/images/logo-header-black.png` — present in the tree, deliberately NOT wired anywhere yet; the themes build swaps variants by theme brightness at the two render sites (screen-header.tsx logo, app-drawer.tsx brandLogo). An earlier same-day version tinted the header mark Vinyl.amber; that tint is removed everywhere in this pass.

Verification: `npx tsc --noEmit` PASS · `npx expo export --platform android` PASS · eslint on both touched files (screen-header.tsx, app-drawer.tsx) fully clean, zero errors. JS-only; no new dependencies; no prebuild.

## Theme system — three themes, live switching (2026-12-08)

His rulings behind this build: a light mode after the fix batch ("after all of this gets fixed I want to implement a light mode as well"), and the logo's white is its OWN dark-theme color with a BLACK variant for light mode — variants swap, the mark is never tinted. This also lands BACKLOG item 7's theme half: Aurora Glass, designed/filed 2026-11-27, is now built.

### Engine design
- One token vocabulary, three palettes in `src/constants/theme.ts`: the `ThemePalette` interface carries every token the old static `Vinyl` object exposed (background, backgroundRaised, backgroundElement, backgroundSelected, border, text, textSecondary, textFaint, amber, amberBright, amberDim, amberWash, cardBorder, danger, success) PLUS new uniform tokens the migration needed: `onAccent` (foreground on accent-filled surfaces — replaces the hard-coded '#14100A' that was scattered through ~10 files), `switchOffTrack`, `progressTrack`, `gradientFrom`/`gradientTo`, `glass`/`glassBorder`, and the per-palette flags `isDark`, `logoVariant` ('light-mark' | 'dark-mark'), `statusBarStyle`.
- The accent slot is named `amber` in all three palettes: Midnight's amber, Aurora's teal, Daylight's deepened amber — consumers stay theme-agnostic.
- Persistence: `prefs.theme: 'midnight-vinyl' | 'aurora-glass' | 'light'`, default 'midnight-vinyl', alongside albumSize in the same AsyncStorage prefs object.
- Reactivity: `useTheme()` (src/hooks/use-theme.ts, rewritten) reads the pref through the existing reactive `usePrefs()`, so `setPref('theme', ...)` re-renders EVERY consumer live — screens, drawer, player/queue sheets, mini player, Settings itself. No restart, no remount key. (First paint on a cold start uses the prefs defaults, exactly like albumSize already did; the saved theme applies the moment prefs load.)
- Migration shape (all 31 consumer files): module-level `StyleSheet.create` became `createStyles(t: ThemePalette)` factories, components call `useTheme()` + `useMemo(() => createStyles(theme), [theme])`, inline `Vinyl.x` became `theme.x`. `Vinyl` survives only as an alias export of the Midnight palette in theme.ts; zero code references to it remain outside that file.
- Status bar: `_layout.tsx` now renders expo-status-bar's `<StatusBar style={theme.statusBarStyle} />` — light content on both dark themes, dark content on Daylight Vinyl (the app previously set no status bar style at all).

### The palettes
- **Midnight Vinyl** — values are EXACTLY the original `Vinyl` object's, token for token; selecting it changes nothing visually. Derived extras: onAccent '#14100A' (the value components used to hard-code), switchOffTrack '#3A342C' and progressTrack '#33291D' (the values settings/mini-player used to hard-code), gradientFrom/To '#0A0908'→'#14110D' (effectively flat matte), glass/glassBorder as faint amber tints.
- **Aurora Glass** — provenance: the FILED 2026-11-27 `AuroraGlass` constant, kept verbatim in theme.ts and consumed directly: background '#071A26', gradientFrom '#0B2A3C', gradientTo '#0E3A34', glass 'rgba(255,255,255,0.08)' (= backgroundElement), glassBorder 'rgba(255,255,255,0.16)' (= border and cardBorder), text '#EAF6F6', textSecondary '#9FC4C4', accent '#39D0C4' (= amber slot). DERIVED (the filing specified nothing for these): backgroundRaised = gradientFrom; backgroundSelected 'rgba(255,255,255,0.14)'; textFaint '#6E9797'; amberBright '#5FE3D8'; amberDim '#1E7A73'; amberWash 'rgba(57,208,196,0.14)'; onAccent '#052A26'; danger '#FF8A80'; success kept '#7BC47F'; switchOffTrack 'rgba(255,255,255,0.18)'; progressTrack 'rgba(255,255,255,0.14)'.
- **Daylight Vinyl** (NEW light theme; two-word name in the Midnight Vinyl / Aurora Glass family — the name is his to change) — warm ivory/paper, NOT a naive invert: background '#F7F1E5', backgroundRaised '#FFFDF7' (paper white, lighter than the ground), backgroundElement '#EFE6D3', backgroundSelected '#E6D9BE', border '#D8CBB0', text '#211A10' (deep warm ink), textSecondary '#5F5340', textFaint '#8A7A5C'. The brand amber is DEEPENED for light grounds: amber '#9A6206' holds ~4.5:1 as text on the ivory background; onAccent '#FFF8EA' (warm cream) holds ~4.7:1 on that amber fill; the vivid amber survives as amberBright '#D98E0B' for decorative/fill use. amberDim '#CBA35C', amberWash 'rgba(154,98,6,0.12)', cardBorder 'rgba(154,98,6,0.35)', danger '#C0362C' and success '#2E7D32' (both deepened for light grounds), switchOffTrack '#CFC2A8', progressTrack '#E0D3B6', gradient '#FBF7EE'→'#F1E7D2', glass 'rgba(255,255,255,0.55)'.

### Logo variant swap
`screen-header.tsx` and `app-drawer.tsx` (the two render sites from the Logo everywhere pass) choose the asset from `theme.logoVariant`: white `logo-header.png` on Midnight Vinyl and Aurora Glass, black `logo-header-black.png` (same geometry) on Daylight Vinyl. No tintColor anywhere — the earlier brief amber tint stays removed, per his ruling.

### App background + chrome
`screen-background.tsx` is per-theme now: Midnight Vinyl keeps the matte theme-background.png image exactly as before; Aurora Glass renders its filed navy-teal gradient (CSS linear-gradient via experimental_backgroundImage, the animated-icon technique) and Daylight Vinyl renders its ivory gradient — the dark matte image does NOT sit under either. Root layout background follows theme.background.

### Hard-coded color sweep (grep for hex/rgba across src/)
Rerouted through tokens: every '#14100A' (player/queue play-pause icons, pinned bar, e-badge, profile avatar/save text, album/playlist Play-button text, connect-form button + spinner) → onAccent; settings switch off-track '#3A342C' → switchOffTrack; mini-player '#33291D', waveform unfilled '#3A3128', queue progress line '#3A2C17' → progressTrack; tailnet-banner's whole hard-coded amber warning palette mapped to backgroundSelected/amberDim/text/amber/onAccent; themed-text's template-blue link '#3c87f7' → amber.
Kept literal, with reasons: pure-black scrims and overlays ('rgba(0,0,0,0.6)' drawer + sort sheet, player pill 'rgba(0,0,0,0.35)', queue strip 'rgba(0,0,0,0.25)', panelScrim 'rgba(10,9,8,0.45)' over artwork, drag shadow '#000') — scrims dim whatever is beneath in every theme; getColors fallback '#000000' — artwork sampling, theme-independent; vinyl-disc's record blacks/grooves — the literal colors of a vinyl record object, only its label follows the accent; animated-icon's blues — the template splash icon, not a themed surface.

### Player tint
The artwork-sampled tint behavior is unchanged and theme-independent (per-track sampled colors, shared-transform tint strip from the frame-slide build). What changed: every fallback/default tint (no artwork, sampling failure, panel without a sampled tint) now resolves to the ACTIVE theme's background instead of matte black, and the tint effect re-runs on theme change — a Daylight user never gets a black fallback panel.

### Settings UI
Settings → Display, directly under Album size: a Theme row group listing all three themes (name + tagline, three swatch dots per theme — background, surface, accent — drawn from that theme's own palette), active theme outlined in its cardBorder wash with a check; tapping writes the pref and the whole app, Settings included, re-skins immediately. The old static "Theme" section (which honestly said Aurora was "not built yet") is removed — it would now be lying.

### Verification
`npx tsc --noEmit` PASS · `npx expo export --platform android` PASS · eslint across src/: 20 errors, 0 warnings — every one a pre-existing kind (react-hooks/set-state-in-effect, purity, immutability on shared-value writes, one no-unescaped-entities in tailnet-banner's untouched text, one in the untouched use-color-scheme.web template hook); no new error kinds on any touched file. JS/TS only; no new dependencies; no prebuild. Awaiting his device verdict: live switching across all three themes, logo variant on the light theme, status bar legibility, and Daylight contrast in real light.

## Fix pass — the whole error-hunt list in one build (2026-12-08, evening)

He spent the afternoon error-hunting the everything-zip, held all builds until
his list was complete, then said GO on all seven items at once. This is that
pass. Item numbers below are the brief's; BACKLOG item 12 holds his original
reports and recordings. The interruption handler's classification logic was
explicitly OUT of scope (the nav-duck question awaits his on-road
Bluetooth-vs-speaker test) — playback-intent.ts and the duck handler are
untouched, and the verified video/permanent-loss path cannot regress from
anything here.

### Item 1 — Queue identity rebuild (queue-content.tsx; pill counter in player-content.tsx)

His governing model is now the code's model: a song has a QUEUE ID (position,
changes on shift) and a PLAYBACK ID (its track ID, never changes), and "now
playing" is tracked by playback ID, with every displayed position DERIVED as
"where this ID sits in the current order."

**THE OFFSET — what it actually was (his 12.8 experiment, answered).** The 3.0
settle path never used the drag's own indexes at all. DraggableFlatList hands
onDragEnd `{ data, from, to }` — `from` = where the dragged entry started,
`to` = where it landed, absolute positions, with `data` already computed by
the library as a single pop+insert. The 3.0 handler ignored all three numbers
except `data`'s ID list, and re-derived the permutation slot by slot:

```
for slot in 0..n: from = current.indexOf(desired[slot], slot); if (from > slot) move(from, slot)
```

The bug lives in that second argument: `indexOf(id, slot)` starts the search
AT the slot being filled — a moving frontier, not the list. Three consequences,
each visible in his recordings:

- **Downward drags decompose into a block shift.** The dragged song's source
  sits ABOVE the slots it vacated, so the search can never see it (indexOf
  returns -1 — his "negative 1" exists literally in this code — and the
  `from > slot` guard silently skips). Instead the loop moves each intervening
  song UP one slot: one downward drag of one song became N TrackPlayer.move()
  calls on N OTHER songs. His words: "it grabs index 0 along with 1 and 2 and
  shifts the queue." That is exactly what the loop did.
- **Why drags from the top behaved:** the frontier starts at slot 0, which is
  also the list's start — the one place the two counting systems coincide.
  Everywhere else they diverge by however far the frontier has advanced past
  the dragged song's source.
- **Identity by ID made it worse:** indexOf matches by song ID, so two copies
  of the same song in one queue are indistinguishable to the loop — it could
  move the wrong copy. (renderItem had the same flaw: `tracks.findIndex` by ID
  resolved the highlight, tap-to-skip, and remove to the FIRST copy.)

**Before (3.0 settle sequence):** finger lifts → local list stays on the
pre-drag order (library holds the cell visually) → handler reads the engine
queue → slot loop issues a SEQUENCE of moves, each firing
PlaybackActiveTrackChanged (suppressed from display by the drag freeze) →
freeze lifts → ONE refresh publishes the engine's order + an ID-derived
position. Failure modes: the visible snap-back to the pre-drag order for the
duration of the sequence (his 12:31 "glitches to its previous position"), the
block shift above, and any divergence between the handler's local mirror
array and the engine poisoning every later step of the sequence.

**After (this pass):** finger lifts → onDragEnd SYNCHRONOUSLY adopts the
library's `data` via setTracks and carries the active position through the
same pop+insert permutation (`indexAfterMove`: the playing entry lands on
`to` if it was the dragged one, shifts by exactly one if the drag crossed it,
and is untouched otherwise) — order, counter, and highlight publish in the
drop commit itself, so no frame after release can show the pre-drag order →
exactly ONE `TrackPlayer.move(from, to)` mirrors the drag in the engine
(move only reorders; playback cannot be interrupted) → ONE reconciliation
read compares the engine's ID sequence to the local mirror: agreement (the
normal case) publishes NOTHING, disagreement (a failed move) earns a full
refresh that self-heals from engine truth. Event-driven refreshes stay frozen
from drag-begin until the move settles, as before.

Also in this item:
- renderItem now takes its index from the library's `getIndex()` — the true
  position of THIS rendered entry — so highlight, tap-to-skip, and remove act
  on the exact copy he touched, duplicates included.
- The player's pill counter (player-content.tsx `refreshQueueInfo`) now uses
  the same ID derivation as the queue sheet (it previously trusted
  `getActiveTrackIndex()` bare). The pinned bars already keyed off
  `useActiveTrack()` (identity) and are unchanged.

**Acceptance, by construction:** (i) a bystander drag changes only the
dragged song's position — the active position moves only when the drag
crosses the playing song, and then by exactly one, with the highlight never
leaving the playing song's row; (ii) dragging the playing song moves its
counter by exactly (to − from); (iii) the only engine call in the whole path
is `move()`, which cannot pause, skip, or restart anything.

### Item 2 — Dragged card opacity (queue-content.tsx + theme.ts)

Verified against the installed draggable-flatlist 4.0.3 source: NEITHER
wrapper around the row paints anything — CellRendererComponent applies only
a transform (plus zIndex/elevation 1 when active), and ScaleDecorator only a
scale. The moving card's ONLY fill was the row's own background, and in the
dragging state that fill was the theme's `backgroundSelected` token. Under
Aurora Glass that token is `rgba(255,255,255,0.14)` — a 14%-alpha glass
color — so on the theme his clearest recording used, the lifted card was
literally filled with a translucent token and the springing neighbor's text
showed through it. (The 3.0 fix had verified the token was opaque under
Midnight and stopped there.)

Fix: a dedicated palette token, `dragSurface`, documented in theme.ts as
MUST-be-opaque (Midnight #2A2118 and Daylight #E6D9BE — their existing
backgroundSelected values, which are opaque; Aurora gets a new opaque deep
teal #14425C, its raised navy lifted one step). The row's dragging fill uses
it, and a new outermost wrapper (cellWrap) now carries the cell's margins
and, while dragging, paints dragSurface across the ENTIRE cell footprint —
margins included — with the elevation/shadow, at opacity 1. Every level of
the moving stack that can paint, paints solid: solid card. The placeholder
keeps its exact previous footprint and dimmed-slot look: empty-looking hole.

### Item 3 — Player text legibility (theme.ts + player-content.tsx + waveform-seekbar.tsx)

Root cause: the theme build made the player's text read the ACTIVE palette,
but the player's backdrop is the artwork tint — dark in every theme. Under
Daylight Vinyl, `text` is deep ink #211A10 and `amber` is deepened #9A6206,
so the title rendered ink-on-dark-tint and sank. Fix: a family of "on-tint"
palette tokens (textOnTint, textSecondaryOnTint, textFaintOnTint,
amberOnTint, borderOnTint, trackOnTint). For the two dark themes they equal
the values those surfaces already used (Midnight/Aurora rendering is
unchanged, token for token); Daylight gets a warm light set — text #F7F0DF
(never pure white), secondary #D9CEB6, faint #AB9C80, accent the VIVID brand
amber #FFB84D rather than its ivory-ground deepened amber. Everything in the
player that renders directly over the tint now reads them: panel
title/artist/album, the "Playing X of Y" pill (text + border), the top
action icons, transport icons and seek labels, position/format times, the
action row (icons active + inactive, labels), the notice line, the queue
grab strip (text, icons, top border), and the waveform (filled = amberOnTint,
unfilled = trackOnTint). What deliberately did NOT change: text on opaque
themed surfaces inside the player (overflow menu, sleep/lyrics panels, chips
— they sit on backgroundElement and keep palette tokens), the play button
(amber fill + onAccent), and the no-track empty state (a themed surface, not
the tint). Companion fix: the tint FALLBACK for a track with no artwork (or a
failed sample) is now a warm near-black (#171310) under the light theme
instead of the ivory palette background — otherwise the on-tint text would
have had a light ground to sink into in exactly that case; under the dark
themes the fallback is still the palette background, unchanged.

### Item 4 — Gradual background transitions (player-content.tsx)

His rule: "transitions will help the majority of these issues, instead of
having it being absolute." The center tint panel now paints a COMMITTED tint,
and a crossfade overlay (an Animated.View filling the center panel, UNDER
the shared scrim so the incoming color is scrimmed identically at every step)
carries the incoming tint. When the resolved center tint changes — the value
is the panel's sampled tint, else the active-track sample, else the dark
base — the overlay fades 0→1 over 380ms (ease-out cubic) and on completion
the incoming color becomes committed and the overlay resets. Covered change
paths: transport buttons, tap-to-skip, queue taps, natural advance (all
arrive as track changes with the frame at rest), AND the late-sample case:
if the new track's color hasn't resolved when it starts, the backdrop first
melts to the fallback and then melts again to the real color when the sample
lands — two gentle fades instead of a pop. The incoming color rides a
Reanimated shared value (fadeColor), so the fade machinery never setStates
inside its own effect; only a completed fade commits. Superseded fades
can't commit over newer ones (a target ref guards commitFade).

The slide case is deliberately EXEMPT, and why: during a swipe the incoming
panel already carries its own tint in with the frame (3.1 build), so at the
settle the correct behavior is continuity, not a fade — a fade there would
flash the backdrop back to the old tint and melt forward again.
refreshQueueInfo detects a slide-settle change (the frame offset is still
non-zero when the refresh runs — that refresh is what resets it) and flags
it; the tint effect then commits the new tint instantly. A flag whose settle
changed nothing (same album, same sampled color) is consumed by the
no-change branch so it can't leak into a later change and cost it its fade.
The frame-slide mechanics themselves are untouched.

### Item 5 — Diagnostics honesty (playback-journal.ts + settings.tsx)

His discovery: the Settings viewer showed a mount-time snapshot and Export
serialized that snapshot (his 13:20 export ended at 13:13:07 — the minute he
had opened the screen). The mechanism, one level deeper than "the screen
didn't refresh": the journal is written from TWO JS contexts (the UI process
and the headless playback-service process), each holding its own in-memory
copy over the same AsyncStorage key. loadJournal() served the UI copy, which
nothing ever refreshed after first load — so events the service recorded
while he was off doing the thing he wanted to diagnose were invisible to the
viewer and the export alike.

Fixes: (a) playback-journal.ts gains mergeEntries (union by
timestamp+kind+detail identity, time-ordered, capped at 50) and
reloadJournal() — re-read storage, merge with the in-memory copy, return the
union. journalEvent's write chain now ALSO merges stored entries before
appending, so an append from one context can't clobber the other's newer
entries. (b) Settings re-reads via reloadJournal() on mount AND on every
focus (expo-router useFocusEffect) — leave the screen, cause an event, come
back, it's there. (c) Export calls reloadJournal() AT PRESS TIME and shares
the formatted journal as TEXT via RN's Share (message payload). The old path
wrote a .txt into the cache directory and shared its file URI; that share
silently failed to reach him, and a text payload has no file to lose.
expo-sharing is not installed and no dependency was added. The viewer box and
Clear are otherwise as they were. (The stale-copy hazard in clearJournal —
the other context can re-merge its memory on its next append — predates this
pass and is unchanged.)

### Item 6 — Home search bar (src/app/index.tsx)

The fake search-bar Pressable under the Home header is deleted, styles and
all. The header's search icon (opens /search) is untouched, as is the search
route itself. One door, as ruled.

### Item 7 — Mini player size (mini-player.tsx)

Row: padding 10 → 12 vertical / 12 horizontal, artwork 44 → 52 (radius 7),
gap 10 → 12, title 15 → 16, artist 13 → 14, control icons 20 → 24 with
larger padding (10×8, hitSlop 10 kept). Total bar height ≈67dp → ≈79dp
(2dp progress + 1dp border + 76dp row). Dependent-geometry audit, as the
brief required: NOTHING hard-codes the old height. The bar is in-flow in the
root layout, so library screens simply get the space that's left; the
player and queue sheets are full-screen absolutes whose rest positions are
0 and screenH; the queue sheet's own pinned bar is a separate component and
was not touched; and the swipe-up-to-queue gesture is attached to this bar's
own wrapper, so its surface grew with the bar. The choreography is unchanged
— the target is just bigger, which was the point.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on all touched files: 10 errors, 0 warnings — every one a
  pre-existing KIND (set-state-in-effect and purity on untouched original
  effects/initializers in index.tsx and player-content.tsx, and
  shared-value immutability, the established pattern for every
  Reanimated write in this codebase). No new error kinds; the one new
  warning an early draft introduced (an unneeded eslint-disable) was
  removed by restructuring the fade to shared values.
- JS/TS only: android/, plugins/, patches/, package.json, app.json
  untouched; no new dependencies; no prebuild.
- NOT touched, per scope: playback-intent.ts, playback-service.ts (the
  interruption classification and the verified video path), the slide
  gesture/commit machinery in player-sheet.tsx.
- Awaiting his device verdict on all seven: drag feel + counter/hold from
  any list position (top/middle/bottom), Aurora drag-card solidity,
  Daylight player legibility, tint melts on button/advance changes, the
  diagnostics refresh/export, and the bigger mini bar.

## Round 2 fix pass (2026-12-08, evening)

Built from BACKLOG item 14 (his second error hunt, GO given 14:22 after
the fix-pass build had been under test all afternoon). One pass, JS/TS
only, no new dependencies, no prebuild. Fences honored: the
interruption handler and playback-intent.ts untouched, the round-1
queue identity model untouched in semantics, lyrics/4.0, offline mode,
and the nav-duck question all left parked.

### Item Zero: seekbar regression + input starvation (BACKLOG 14.3)

THE PRIORITY, and a regression the round-1 fix pass introduced (seek
"wasn't an issue before this patch"). Symptoms: tap-to-seek did not
hold the tapped position, and after a seek the whole app went
unresponsive for seconds, with touches in the queue and on Home
executing late (queued, not dropped). The journal export (14:20,
window 14:11-14:19) proved his four play taps were all heard and
issued (14:11:21/:27/:32/:34) while the screen showed nothing, and
that the freeze was episodic and self-clearing (crisp toggles by
14:18:35).

WHAT THE INSTRUMENTATION FOUND. The investigation combined a static
audit of the player paths against the installed library sources with
a new __DEV__-only counter module (src/services/perf-counters.ts:
refresh started/published/discarded/skipped, queue refresh
published/skipped, color samples, seeks issued) left in as a
regression tripwire. The backlog theory from the BACKLOG was right in
shape but wrong about the address: the pile was not the tint
crossfade. The hogs, in order:

1. THE SEEKBAR ITSELF (the epicenter). The old waveform-seekbar had
   two stacked defects. (a) Its gesture object was rebuilt on EVERY
   render, never memoized, and its onEnd closed over the scrubRatio
   React state from whichever render happened to create that gesture
   instance, routinely a stale or null value: the seek simply never
   fired, and the bar snapped back to the playing position. That is
   the "does not hold," mechanically. (b) Every pan move event fired
   runOnJS(setScrubRatio), a JS-thread setState that re-rendered all
   56 bars. Move events arrive far faster than React can render, so
   a single scrub enqueued an unbounded backlog of renders on the JS
   thread. Every other input in the app (queue taps, Home taps, the
   play button) queued behind that pile and fired late, and the
   pile drained when the scrubbing stopped, which is exactly the
   episodic, self-clearing freeze he recorded. Round 1's part in
   this: the fix pass restyled the player onto the on-tint token
   family and reworked the surfaces around the seekbar, which raised
   the per-render cost of the tree the seekbar's renders dragged
   along; the unmemoized gesture plus per-event setState pattern
   predated the pass, but the pass made its backlog expensive enough
   to starve the app.
2. RNTP useProgress PUBLISHES STALE POSITIONS. Verified in the
   installed source (node_modules/react-native-track-player/lib/src/
   hooks/useProgress.js): it polls getProgress() on an interval with
   NO track-identity guard, and resets to zero on
   PlaybackActiveTrackChanged. A poll that starts before a track
   change or a seek and resolves after it publishes the OLD position
   after the reset. That is the seekbar flash and the position half
   of the chimera frames, and the window widens with bridge latency,
   which the 500-track fetches below were busy inflating.
3. PER-CHANGE FAN-OUT AT 500 SCALE. On every track change, three
   surfaces each called TrackPlayer.getQueue() (the player refresh,
   the queue sheet refresh, the sheet's art-bounds refresh): three
   500-track bridge fetches per change. PlayerContent then stored
   all 500 tracks in state to render 3 panels and re-rendered its
   full tree (six large Image elements with inline-recreated source
   objects) at 2Hz via useProgress(500), and sampled artwork colors
   for THREE panels per change (the traveling tint strip's
   neighbors) instead of one.

THE FIXES. Per-change visual work is now cheap and cancellable, the
newest state wins, stale work is discarded:
- Seekbar rewritten (components/waveform-seekbar.tsx): the scrub
  position lives in a Reanimated shared value written directly by
  the gesture worklets; the fill is one clipped overlay whose width
  follows the shared value on the UI thread; the 56 bars are
  memoized elements rendered once per track. A scrub crosses to the
  JS thread exactly ONCE, at release, reading the final ratio from
  the shared value, so the seek always fires with the position the
  finger actually left. Nothing per move event touches React state.
- Guarded progress (src/hooks/use-guarded-progress.ts): polls the
  same way RNTP does but stamps each poll with the active track's
  ID and discards the result if the track changed underneath it;
  on a change it resets to zero with the new track's own duration.
  Replaces useProgress in the player (500ms), the queue's current
  row and subheader (500ms), and the mini player (1000ms).
- Seek hold (player-content.tsx): after a seek, the display shows
  the seek TARGET until a poll lands within 1.25s of it (the seek
  took) or a 2s grace expires (it did not). Pre-seek polls can no
  longer snap the bar or the clock back.
- Shared queue fetch (getQueueShared in services/playback.ts): one
  in-flight getQueue() promise shared by all readers; no time-based
  cache, so no reader can act on a stale order. The queue sheet's
  post-move reconciliation deliberately still reads directly (it
  must see the post-move truth).
- Player window state: PlayerContent stores a 3-track window
  [previous, current, next] plus index and total, not the queue.
  The sliding strip's transform moved into a memoized SlidingFrame
  leaf so parent re-renders no longer rebuild it.
- Color sampling per change dropped from three panels to the one
  active track (the other two existed only for the traveling tint
  strip, deleted under item 2a below).

RE-TESTS OWED BY THE 14:11 RECORDING, reported explicitly:
(i) Ghost Story text doubling during a Daylight queue drag. The
mechanism that could produce it (the queue body re-rendering mid-
drag on its 2Hz progress subscription, reconciling rows the drag
library was simultaneously holding displaced) is removed by
construction: the body no longer subscribes to progress and rows are
memoized (item 1). (ii) Mini bar wash-out on Home. Its mechanism is
also removed by construction: the bar's artwork is now a component
memoized on its URI, so progress-tick re-renders no longer hand the
Image a fresh source object and flash the placeholder (a light
solid under Daylight Vinyl, which reads as a wash-out). The builder
had no device: both are mechanism-removed, and the DEVICE RE-TEST IS
THE VERDICT. If either reproduces with a live thread, it gets
promoted to its own item as a real defect.

### Item 1: queue drag feel at 500 scale (BACKLOG 14.1)

Correctness was already right (his playback-ID model tracked the
playing track 51 to 53 through a drag). The feel problems were
render economy and tuning:
- Rows are now a memoized QueueRow component behind a useCallback
  renderItem. Before, renderItem was an inline closure whose
  identity changed on every parent render, which defeats
  DraggableFlatList's internal render memoization (verified in the
  installed source: its render wrapper is a useCallback keyed on
  props.renderItem), so every parent tick re-rendered every visible
  row, including mid-drag: the overlap, double-render, and slot
  jumps in his recording.
- The queue body no longer subscribes to progress. The current
  row's progress hairline and the "ends" subheader are small
  self-subscribing components on the guarded hook; the 500-row
  list itself renders only when its own facts change.
- refresh() publishes a new track array ONLY when the ID sequence
  actually changed; a bare track change now costs one setActiveIndex
  instead of a 500-object array replacement.
- Keys are stable per queue entry: track ID plus occurrence ordinal
  among copies of that ID, so duplicates stay distinct without
  positional keys (the old keys embedded the index, so every reorder
  re-keyed the moved entries in the library's cell bookkeeping).
- Pickup latency: handle long-press 120 to 100ms, row-body
  long-press 200 to 150ms. The delay IS the pickup latency he
  called "not responsive enough"; 150ms keeps a deliberate press
  distinct from a scroll or tap.
- Auto-scroll: speed 100 (library default) to 50, threshold 30 to
  24, so the list only travels when a drag means it, at half the
  runaway speed. Displacement spring: damping 24 / stiffness 220 /
  mass 0.4 against the library default (20 / 100 / 0.2, heavily
  overdamped, rows crawled into their slots): same no-overshoot
  character, roughly double the approach speed. FlatList windowing
  set (windowSize 11, maxToRenderPerBatch 12; the library passes
  extra props through to its AnimatedFlatList and forces
  removeClippedSubviews off itself).
- All of it lives in one DRAG_TUNING constant at the top of
  queue-content.tsx for re-tuning after device testing. Round-1
  identity/settle semantics (single move, synchronous drop commit,
  one reconciliation read) are byte-for-byte the same logic.

### Item 2a: background fades in place (BACKLOG 14.2a)

His ruling supersedes the 3.1 traveling tint and round-1's swipe
exemption: the background does not move with the album art. The
three-panel tint strip is deleted. The backdrop is ONE stationary
full-screen layer (committed tint, crossfade overlay, shared scrim)
behind everything, and it crossfades old tint to new tint on EVERY
track change, swipes included: the card slides over a background
that is melting in place. The 380ms crossfade machinery from round 1
carries over unchanged apart from losing its slide exemption and
its per-panel tint inputs.

### Item 2b/2c: the flash-back (BACKLOG 14.2c, his primary glitch)

Frame proof showed chimera frames (the new title wearing the old
song's artist, album, and position) and a ~0.25s full return of the
old song. The disease was multiple publishers on different clocks:
title from useActiveTrack, panels from a full-queue state set by an
unguarded async refresh, position from an unguarded progress poll.
The cure is structural, in three parts:
- ONE publisher: the player refresh is the only writer of
  track-change state for this screen, and it publishes atomically:
  the 3-track window, the index, and the total, all derived from
  the same freshly read queue and active track, in one commit.
  Title, artist, album, position counter, and format all render
  from that one track object.
- GENERATION GUARD: each refresh takes a generation number; a
  refresh that resolves after a newer one started discards its
  results and publishes nothing. In a rapid skip run, the LAST
  refresh is the only one that can land, so a stale path re-
  publishing the previous track is not unlikely, it is impossible
  on this path.
- SKIP-IF-SAME plus guarded progress (Item Zero): a refresh whose
  window is unchanged publishes nothing, and progress can no longer
  carry the old track's clock across the boundary.

### Item 2d: seekbar touch (BACKLOG 14.2d)

The gesture-fidelity half of the seekbar problem (the holding half
is Item Zero). Audit findings: the old bar's Pan had no activation
discipline (minDistance 0, no offsets) inside a ScrollView beneath
two card pan recognizers, and its touch wrap was exactly the 36dp
bar row. The rewrite: one memoized Race(Pan, Tap); the Pan claims
only clearly horizontal movement (activeOffsetX 6dp) and fails back
to the scroll view on vertical intent (failOffsetY 14dp); the fill
follows the finger on the UI thread continuously; the seek lands
where released because onEnd reads the shared value, not a closure;
and the touch target is a 44dp wrap around the visually unchanged
36dp bar row. The "tampered margins" he felt were the thin,
contested target; both halves are fixed.

### Item 2e/2f: the text fade system (BACKLOG 14.2e/f, his design)

On a settled track change, the metadata TEXT (title, artist, album;
text only, never the artwork, never the background) fades OUT with
the old song over 0.75s and IN with the new song over 0.75s. The
fade does not begin until track changes have been quiet for 1
SECOND. Rapid skip runs stack no fades: each change resets the
quiet timer, and after the quiet second exactly ONE fade runs to
the final song's text. If a change lands mid-fade, the fade-out's
swap step reads the LATEST live track (the target simply moves),
and a completion check reschedules if the live track moved on
during the fade-in. Both numbers are his, confirmed by him, and
both live as tunable constants in SHEET_TUNING (player-sheet.tsx):
textSettleMs 1000, textFadeMs 750.

COMPOSITION WITH THE SWIPE SLIDE, stated explicitly as the brief
required: the slide IS the transition for a swipe. The card,
artwork and text together, physically carried the new song in, so
fading the text again after a settled swipe would double-transition
and read as a glitch. A slide settle therefore syncs the text
INSTANTLY (the refresh flags it: frame still offset AND the
centered track actually changed), and any pending fade machinery is
cancelled. Every non-slide change (transport buttons, queue taps,
natural advance, remote skips) has no physical carrier, so it gets
the debounced fade. Both paths converge on the same settled state;
the debounce governs the fade path only. Implementation: the center
panel renders its ARTWORK from the live window track and its TEXT
from the controller's settled track, wrapped in an opacity animated
view; side panels render their own tracks' text unfaded, since they
exist to be slid, not read.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on all touched files: only the three pre-existing
  error KINDS remain (react-hooks/immutability on shared-value
  writes, the established Reanimated pattern in this codebase;
  react-hooks/purity on the pre-existing Date.now() initializers;
  react-hooks/set-state-in-effect on pre-existing effects). One new
  kind an early draft introduced (react-hooks/refs, ref writes
  during render in the guarded-progress hook and the text
  controller) was eliminated by moving the ref syncs into effects.
  No new error kinds, no warnings.
- JS/TS only: no new dependencies; android/, plugins/, patches/,
  package.json, app.json untouched; no prebuild.
- NOT touched, per scope: playback-intent.ts and the interruption
  handler (verified healthy by three journal exports), the queue
  identity model semantics, player-sheet.tsx beyond the shared
  queue fetch and the two SHEET_TUNING constants.
- Awaiting his device verdict on: tap-to-seek holding instantly,
  input staying live through rapid skip runs in a 500-song queue,
  drag feel at 500 (pickup, displacement, auto-scroll), the
  stationary background melt on swipes, the absence of the
  flash-back, the 1s + 0.75/0.75 text fade feel, and the two
  re-tests (Ghost Story doubling, mini bar wash-out).

## Round 3 fix pass (2026-12-08, night) — the continuous line, drag feel, swipe text

Scope was exactly his three issues, restated by him after the reset
(BACKLOG item 16; CURRENT_STATE.md is the operative brief). One
builder, one pass.

### Item 1 — the progress bar is ONE CONTINUOUS LINE, and seeks are verified

The 56-bar waveform component is deleted. `src/components/seekbar-line.tsx`
renders a track line, ONE fill element whose width is a single
Reanimated shared value, and a playhead dot that rides the fill's edge
as its child. Between the twice-a-second position polls the fill
glides (short linear timing); jumps (a landed seek, a track change's
reset) snap, because gliding backward would read as a rewind. While
the finger is down the finger is the truth, and the line swells
slightly so the grab is visible. Touch target stays 44dp.

WHY THE OLD SEEK DID NOT LAND — the diagnosed reason, from the actual
round-2 code, link by link:
1. The bar was the only RNGH GestureDetector in the player living
   INSIDE the RN ScrollView (its waveBlock sat in the scroll
   content). Every touch first had to survive arbitration with the
   ScrollView's own handler. The control case proves the point: the
   card's art gesture lives OUTSIDE the ScrollView and has always
   fired reliably; the bar's recognizers were the ones that died.
2. The Tap recognizer's handler defaults `shouldCancelWhenOutside`
   to true (verified in the installed gesture-handler source,
   TapGestureHandler.js config). A tap whose contact patch drifts a
   few points outside the 44dp band before release — routine with
   large fingers on a curved screen — is cancelled outright: no
   onEnd, no seek, no trace.
3. The Pan's seek lived only in onEnd. When the scroll handler
   cancels the gesture, onEnd never fires; onFinalize (which does
   fire) did not seek. A stolen drag was a silent no-op.
4. After those, seekTo was fire-and-forget: nothing ever confirmed
   the engine took the position, so any break above presented
   identically and invisibly as "the bar ignores me."
The freeze in the frame-verified video (position reset to 0:00,
clock frozen 4+ seconds while the transport showed playing) has its
own mechanism, in `useGuardedProgress`: the poll loop awaited
`TrackPlayer.getProgress()` with NO timeout. One call that never
settles — the native player busy inside a seek or track transition —
stalls the loop forever, and the display sits on the track-change
reset's honest 0:00 while the engine plays on.

The fixes, per link: the bar is now FIXED CHROME outside the
ScrollView (between the header zone and the scroll, where the times
and format line live with it); the tap recognizer sets
`shouldCancelWhenOutside(false)`; touch-down paints the target from
the gesture's own begin event; release commits exactly once, reading
the ratio from the shared value the worklets wrote. Every poll in
`useGuardedProgress` now goes through `pollProgressOnce`, which
abandons a getProgress call at a 1200ms deadline and polls on (a hung
poll also bumps the `progressPollTimeouts` perf counter). And seeks
are VERIFIED in player-content: after seekTo, a verifier polls the
engine's real position (same deadline-guarded poll) until it lands
within 1.5s of the target, the track changes, a newer seek
supersedes, or 2000ms run out. The display holds the target only
while verification is in flight — a position the engine is verifiably
taking. Success releases to live polls (`seeksVerified`); failure
releases to the engine's truth, bumps `seeksFailed`, and writes a
`seek-failed` entry to the playback journal, so a bad seek is a
recorded fact in Settings → diagnostics. Acceptance by construction:
the fill, the elapsed-time text, and the display position all derive
from the same published position state, so they cannot disagree;
the position display cannot freeze while the engine reports playing,
because the poll loop can no longer stall.

### Item 2 — queue drag: responsiveness and fluidity at 500

The round-1 identity/settle semantics are untouched (fenced,
verified). Profiling the real drag path found the remaining costs in
the rows and the numbers; all numbers live in the now-EXPORTED
`DRAG_TUNING` in queue-content.tsx:
1. ARTWORK was the big one: every row decoded the track's 600px
   cover (baked for the player by songToTrack) into a 46dp thumb
   through RN's Image, no cache policy, no recycling key. Rows now
   rewrite the Subsonic size parameter to 150 at render and load
   through expo-image with memory-disk cache and a per-entry
   recycling key (the stable id+occurrence key). ~16x fewer pixels
   per thumb; recycled cells cannot flash another entry's cover.
   The queue sheet's pinned mini bar got the same treatment.
2. PICKUP: long-press delays down again — row body 150 → 120ms,
   handle 100 → 80ms.
3. AUTO-SCROLL: speed 50 → 70 (round-2's halving made deliberate
   far drags crawl), engage threshold 24 → 30 (faster travel, but
   only once the finger is committed to the edge — the runaway
   guard is the wider band, not the slower speed).
4. DISPLACEMENT SPRING: stiffness 220 → 300, mass 0.4 → 0.35,
   damping 24 → 28. Slots open decisively without overshoot.
5. BATCH: maxToRenderPerBatch 12 → 16, so an auto-scrolling drag
   meets mounted rows instead of blanks.

### Item 3 — swipe text: the slide crossfades, one controller owns the words

His ruling: buttons fluid, swipes abrupt. Round-2's composition
synced a swipe's text instantly at the settle when its offset sniff
worked — and when the sniff missed (the sheet's own listener or the
commit's safety timer zeroing artSlideX before the refresh read it),
a swipe's text took the full 1s-quiet + 1.5s fade route while its
artwork had already arrived: the frame-verified 2-second title lag.
Two failure modes, alternating by timing — abrupt or lagging, never
fluid.

The fix is unification, in two halves:
- THE SLIDE CROSSFADES THE TEXT. Panels are now a `TrackPanel`
  component; each panel's text opacity is a function of the slide's
  progress on the UI thread: the center panel's words dissolve as
  the frame leaves center (1 - |progress|), the incoming panel's
  words resolve as it arrives (progress in its direction). The
  artwork does not fade — it slides at full strength, as before.
  A cancelled drag crossfades back with the spring. There is no
  instant in a swipe where the words snap, and no moment where the
  settled art waits on lagging words.
- THE HANDOFF IS DETERMINISTIC. player-sheet sets a new shared
  flag, `artSkipDelivered`, on the UI thread in the slide
  completion callback, BEFORE firing the skip — exactly once per
  committed slide. The refresh that absorbs the change reads and
  clears it; only a refresh that actually changed the center earns
  the sync, which sets slideSyncRef for the text controller. The
  controller then advances the settled text to the new track in the
  same commit, cancelling any pending timed fade. At that instant
  NOTHING on screen changes: the words already are the new track's,
  at full opacity, crossfaded in by the slide itself. No second
  fade (that would blink), no snap (no content changes under a
  static opacity), no lag (no timer is involved). After a settled
  swipe the text rests exactly as after a settled button fade —
  new song's words, full opacity, settled, no timers pending —
  and the center panel's opacity remains the PRODUCT of the
  controller's timed-fade opacity and the slide crossfade, so a
  button fade and a slide can never fight over the same words.
  The timed path (1s quiet, 0.75 out / 0.75 in, his numbers) is
  unchanged for buttons, queue taps, natural advance, and remotes.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on all touched files: 18 errors, 0 warnings, only
  the three pre-existing kinds (react-hooks/immutability on
  shared-value writes, react-hooks/purity, react-hooks/
  set-state-in-effect). The new files (seekbar-line.tsx,
  use-guarded-progress.ts, perf-counters.ts) are individually
  clean. No new error kinds.
- No new dependencies (expo-image was already in the tree);
  JS/TS only; no prebuild; patches/, plugins/, app.json untouched.
- Deleted: src/components/waveform-seekbar.tsx (replaced by
  seekbar-line.tsx). Note for the Windows extract-over install:
  the stale waveform file may remain on disk there; nothing
  imports it.
- NOT touched, per scope: playback-intent.ts and the interruption
  handler, the queue identity/settle semantics, themes, the
  background tint system.
- Awaiting his device verdict on: tap/drag seeks landing and the
  clock agreeing with the fill; the position never freezing while
  playing; drag pickup/displacement/auto-scroll feel at 500;
  swipe text dissolving in with the slide instead of snapping or
  lagging; and, if a seek ever fails on device, a `seek-failed`
  line in the diagnostics journal saying so.

## Correction pass (2026-12-08, evening) - stationary text, the bar-touch crash, the queue rebuilt on one publication

Built on his round-3 verdicts and two rulings he made while
scoping it: the text ruling (15:58, "the title, artist and
everything else with the text SHOULDN'T MOVE with the album
art") and the Item B correction (16:34, verbatim: "the seek
path wasn't the issue, the issue was when I touched the
progress bar the application crashed"). One pass, three
items. JS/TS only; no new dependencies; playback-intent.ts
and the interruption handler untouched.

### Item A - the text no longer moves with the album art

What round 3 did: each sliding panel carried its own
metadata block, crossfaded by slide progress. On device the
titles rode the panels and doubled across the seam.

What this pass does (player-content.tsx):
- The panels are ARTWORK ONLY now (TrackPanel became
  ArtPanel: an image and nothing else). No text is rendered
  inside any sliding panel, so no frame can show text riding
  the slide or two songs' words superimposed in the player.
- The metadata (title, artist, album) renders in ONE
  stationary block under the frame, at the same fixed height
  (PANEL_META_HEIGHT) the panels used to carry. It never
  translates; it is not inside the sliding frame at all.
- The text-fade controller (his numbers: 1s quiet,
  0.75s out / 0.75s in, SHEET_TUNING.textSettleMs /
  textFadeMs) is now the SINGLE text behavior for every
  change path: swipe, buttons, queue taps, natural advance.
  The round-3 slide handoff is deleted with the machinery
  that fed it: the per-panel slide-progress crossfade, the
  centerTextOpacity product, the slideSyncRef branch in the
  controller, and the artSkipDelivered shared value (removed
  from player-sheet.tsx as well, including its write in the
  slide completion callback - the slide still commits its
  skip exactly as before; it just no longer marks the
  delivery for a text system that does not need marking).

### Item B - the crash was in the progress bar's TOUCH path

His correction reframed this item, and the code bears him
out: the seeks LAND (his video showed three landed seeks,
fill and clock agreeing), so the round-3 seek verification
was left exactly as built. The investigation went to what a
touch on the bar itself does, and the mechanism is in
seekbar-line.tsx's round-3 touch layer:

1. Gesture.Race(pan, tap) composes with NO relations.
   RNGH 3.3's own composition source
   (lib/module/handlers/gestures/gestureComposition.js):
   a Race is a plain ComposedGesture whose prepare() only
   merges the composition's simultaneous/requireToFail
   arrays - for Race both are empty. So neither recognizer
   waits for the other to fail: BOTH native handlers ran
   concurrently on every touch. A plain tap therefore ran
   the pan's full worklet chain too - the pan's onBegin
   fires on touch-down (STATE_BEGAN) and wrote the touch
   state (touching / touchRatio / scrubRatio) - and when
   the tap then activated at ACTION_UP (TapGestureHandler.kt:
   activate() immediately calls end()), the orchestrator
   cancelled the pan mid-sequence, its onFinalize writing
   the same shared touch state the fill derives from.
   Rapid successive touches (his video: three seeks in
   about three seconds, then death on a touch) overlapped
   these begin/commit/cancel sequences across touches, in
   the one component where a tap and a pan shared a surface
   with no arbitration between them.
2. The line's swell restarted a withTiming animation from
   INSIDE a useDerivedValue on every touch edge - touch
   down AND touch up each restarted it, while an animated
   style consumed the value. It was the only place in the
   app that starts an animation inside a derived value.
3. The GestureDetector's child View was the only detector
   child in the app WITHOUT collapsable={false} (the
   player header zone, card viewport, mini player wrap,
   and queue header all set it) - on Fabric, handler
   attachment was left to a view the renderer may flatten.

The rebuild (seekbar-line.tsx only; the seek path and its
verification are untouched):
- Gesture.Exclusive(pan, tap): the tap may fire only after
  the pan has FAILED. One winner per touch, structurally -
  there is no loser left for the orchestrator to cancel
  mid-sequence.
- A commit guard in the bar drops a duplicate commit of
  the same ratio within 350ms, so no touch sequence can
  double-fire a seek out of this component.
- The swell animation now lives in the animated style
  itself (withTiming inside useAnimatedStyle - the
  canonical pattern). No animation is started inside a
  derived value anywhere in the file; the remaining derived
  value (fillRatio) only reads.
- The detector child is collapsable={false}, matching
  every other detector in the app.
Acceptance framing: repeated touches on the bar - taps and
drags, rapid or slow - now run a single-winner,
single-commit touch path; seeks keep landing through the
unchanged round-3 machinery (verified seeks, seek-failed
journal entries, fill/time/engine in agreement).

### Item C - the queue, adapted from Jellify

Frame-verified failures (his 16:02 video, 20-song queue):
the moving row's text doubling over neighbors during drags;
the pinned bar twice rendering two songs' text superimposed
on a plain track change; the header counter flickering
3 -> 2 -> 3 of 20 after the playing song was dragged to the
top, with one more order twitch after the drop.

Root causes found in the round-3 code:
- MULTIPLE PUBLISHERS. The queue sheet kept its own track
  list + index (local state and refresh), the player derived
  its own window/index from the engine, and the pinned bar
  and mini player each read useActiveTrack() directly. On a
  plain track change, two publishers could transiently
  disagree while both were on screen - that is the pinned
  bar's superimposed text.
- TWO INDEX DERIVATIONS IN SEQUENCE after a drop:
  onDragEnd first permuted the local index (indexAfterMove),
  then a later engine refresh/reconciliation re-derived it.
  Two different answers landing in sequence IS the
  3 -> 2 -> 3 flicker.
- DRAG RENDER LAYERS: the library's ScaleDecorator wrapped
  the moving cell in an extra animated layer scaling it to
  1.05, past its own footprint; and each row carried TWO
  drag-initiation bindings (row body and handle), two
  recognizers that could both engage the same drag.

What was built:
- ONE STORE (new: src/store/use-queue.ts). It holds the
  queue and the playing track's ID together; the index is
  derived from the ID against the very array it ships
  with, inside the same set(). publish() is publish-if-
  changed by ID sequence + active ID, so redundant engine
  reads cost no renders. Queue and index can never be
  observed out of sync because they are never committed
  separately.
- ONE WRITER (new: src/services/queue-sync.ts).
  refreshQueueFromEngine() reads the engine queue + active
  track and publishes them together (in-flight shared,
  suppressed while a drag commit is in flight).
  reorderQueue(from, to, droppedOrder) is the atomic drag
  commit: remember the playing track by ID -> commit the
  dropped order in ONE publish (index re-derived by ID in
  the same commit, so no frame after release shows the
  pre-drag order) -> one TrackPlayer.move -> read the
  ACTUAL queue back from the engine -> commit the read-back
  only if its ID sequence disagrees. There is exactly one
  index derivation in the whole system now (by ID, inside
  publish), so there is nothing for the counter to flicker
  between.
- EVERY SURFACE READS THE ONE PUBLICATION: the queue rows
  and highlight, the queue's pinned bar, the root mini
  player, and the player's window/counter pill all read
  the store (useActiveTrack survives only as a pre-first-
  publish fallback in the two bars). Two songs' text can
  no longer overlap in the pinned bar: it renders exactly
  one track object from exactly one publication.
- MUSICLET BEHAVIORS he chose (queue scope only): drags
  initiate from the grip HANDLE only (the row body's
  long-press binding is removed; tap-to-skip is unchanged);
  the playing song's highlight is painted on its row, so it
  travels WITH the row during a drag; the header counter
  follows the playing song's slot LIVE during a drag -
  queue-content keeps only ephemeral drag state (drag start
  + the library's placeholder index, via
  onPlaceholderIndexChange) and displays
  indexAfterMove(committed, from, placeholder) without
  republishing the queue.
- DRAG RENDERING: ScaleDecorator is gone; the pickup scale
  (1.03) is a static transform on the cell wrapper. The
  moving cell is one solid card: cellWrap and the row both
  paint the fully opaque dragSurface, and the current
  row's translucent amberWash can never be the moving
  surface (rowDragging composes after rowCurrent, as
  before).
- GLASS-BEVEL HIGHLIGHT (his styling choice, 16:12 -
  function first, this is the styling): new theme tokens
  glassBevelLight / glassBevelDark in all three palettes
  (derived values, tunable after device testing). The
  current row gets a 1.5px outer ring in the dark bevel
  tone (every row carries the ring's width, transparent
  when not current, so nothing shifts layout) plus an
  overlay with light top/left edges and shaded bottom/
  right edges. The overlay is a child of the row, so the
  highlight travels with the playing song's row during a
  drag and composes on top of the solid drag card.
- Both shuffle toggles (queue header, player) now trigger
  a store refresh after setQueueShuffle resolves - a
  shuffle permutes the engine's order with no track change,
  and the list must show the order the engine holds.
- player-content's own refresh machinery (refreshQueueInfo,
  its generation guard and window state) is deleted; its
  window/pill are pure derivations of the store, and its
  track-change listener keeps only per-screen chrome
  (lyrics reset, repeat/shuffle re-reads, slide absorption).
  player-sheet's listener is the central refresh trigger
  (the sheet is always mounted), plus a mount refresh.

HOW THE ADAPTATION DIFFERS FROM THE JELLIFY SOURCE
(plainly, per his adapt-never-copy rule): the reference
(reference/jellify-queue/, MIT, quarantined - nothing
imports it, and tsconfig now excludes it from compilation)
was read for PATTERNS only. What was taken: the idea of a
single store holding the queue and the active index
together with the index derived from identity, and the
read-back-after-reorder discipline. What is different:
Jellify's store is an MMKV-persisted zustand store for a
different engine (react-native-nitro-player) and a
different queue-item type; Scraftie's store is in-memory
only (the engine owns persistence), holds RNTP Track
objects, and publishes-if-changed by ID sequence, which
Jellify's does not. Jellify reorders with react-native-drax
and a multi-step optimistic updater; Scraftie stays on
react-native-draggable-flatlist (his library fence - no
new dependency) and commits through a single
TrackPlayer.move plus an engine read-back in a dedicated
sync service, a shape the reference does not have (its
reorder helper is engine-side only). The live counter
during drags, the handle-only initiation, the glass-bevel
highlight, and every line of the implementation are
Scraftie's own, written against its engine, store, and
theme system.

### Verification

- `npx tsc --noEmit` PASS. (One infrastructure fix: the
  quarantined reference folder was being swept into the
  project's typecheck by tsconfig's `**/*.ts` include and
  failing it on the reference's own missing dependencies;
  tsconfig now excludes `reference/`, which also hardens
  the quarantine - the reference is not part of the app.)
- `npx expo export --platform android` PASS.
- `npx eslint` on all touched files: 17 errors, 0 warnings,
  only the three pre-existing kinds (react-hooks/
  immutability on shared-value writes, react-hooks/purity,
  react-hooks/set-state-in-effect) - no new error kinds.
  The new files (store/use-queue.ts, services/queue-sync.ts)
  are individually clean, as are seekbar-line.tsx,
  mini-player.tsx, and theme.ts.
- No new dependencies; JS/TS only; no prebuild; patches/,
  plugins/, app.json untouched. tsconfig.json changed only
  to exclude the reference folder (above).
- NOT touched, per scope: playback-intent.ts and the
  interruption handler; the seek-verification machinery in
  player-content (Item B was the bar's touch path only);
  themes beyond the two new bevel tokens; lyrics; offline.
- Awaiting his device verdict on: the player text staying
  put while the art slides, melting in place on every
  change path; repeated rapid touches on the progress bar
  (taps and drags) never crashing, with seeks still
  landing; queue drags showing one solid card with no text
  doubling; the pinned bar never superimposing two songs;
  the counter holding steady after a drag of the playing
  song, and following its slot live during the drag; the
  glass-bevel highlight reading as glass on device.

## Copied-queue pass (2026-12-08, evening) - the queue is Jellify's now

At his direction after the correction pass's device verdict
(the adapted drag STILL rendered the moving row translucent
with text doubling; stationary text verified working in the
same video and is NOT touched here): "time to break a rule,
we do need to copy the code for the queue." The adapt-don't-
copy rule is revoked for the queue. Jellify is MIT-licensed;
the LICENSE stays in reference/jellify-queue/, and every
copied file carries a header naming Jellify-Music/App and
MIT.

### Copied files (from reference/jellify-queue/, i.e. github.com/Jellify-Music/App)
- src/components/Queue/index.tsx - their DraxList over
  LegendList: animationConfig 'spring', lockToMainAxis,
  extraData={currentIndex}, itemExiting FadeOut, recycleItems,
  estimatedItemSize, initialScrollIndex/Offset, and their
  drawDistance comment, verbatim.
- src/components/Queue/components/track.tsx - their row:
  DraxHandle, tap-to-skip row body and remove icon, each with
  their useTapGesture/runOnJS wiring, and the row's index
  found by ID lookup in the store queue.
- src/stores/player/queue.ts - their zustand store: queue +
  currentIndex in one store, every setter, and the selector
  hooks (usePlayQueue, useShuffle, useQueueRef,
  useCurrentTrack, useCurrentTrackId, useCurrentIndex,
  useRepeatMode, setNewQueue, clearQueueStore,
  updateQueueTracks).
- src/player/queuing/reorder.ts - their atomic reorder
  commit: remember the current track by identity, perform the
  engine reorder, read the ACTUAL queue back, re-derive
  currentIndex by track ID, commit queue + index in ONE
  setState.
- src/configs/styling/drax.ts - verbatim (hoverStyle
  opacity 0.9, scale 1.05; dragHandle true).

### Seams translated (the only changes, each forced by our stack)
- ENGINE: react-native-nitro-player -> react-native-track-
  player. Their reorder gates on a Nitro PlayerQueue playlist
  id and reorders inside the playlist by track id; RNTP has a
  single queue, so the gate drops and the reorder is
  TrackPlayer.move + TrackPlayer.getQueue read-back. Their
  TrackItem -> RNTP Track (identity is String(track.id), the
  Subsonic song ID); their RepeatMode string union -> RNTP's
  RepeatMode enum; their `Queue` source-label type -> our
  source label string. New thin modules carry their module
  shape: src/player/controls.ts (skip), src/player/
  interfaces.ts (QueueOrderMutation), src/player/queuing/
  index.ts (removeItemFromQueue, imported by their row from
  the folder, exactly as upstream).
- UI KIT: Tamagui -> plain React Native views in Scraftie's
  theme tokens (all three themes). Their global Track
  component -> Scraftie's row content (artwork at thumb size
  through expo-image with a per-entry recycling key, title,
  artist, duration, downloaded marker, explicit badge) inside
  their row structure; their icon font -> lucide (GripVertical,
  CircleMinus). Their Jellyfin DTO mapper (getTrackDto) and
  useCurrentTrackItemDto are not carried over - the RNTP
  Track IS the row model here.
- STORAGE: persistence NOT brought over. Their store wraps
  the state in zustand/persist over react-native-mmkv;
  Scraftie does not persist its queue and no native
  dependency was added for a feature he never asked for. The
  store is in-memory only - same fields, setters, and hooks.
- HEADER: theirs is not used. Scraftie's queue header
  (dismiss zone, "X of Y - total - ends" counter line,
  search, source chip) stays in components/queue-content.tsx,
  reading the copied store; the counter still follows the
  playing song's slot LIVE during a drag, now via DraxList's
  onDragStart/onDragPositionChange/onDragEnd callbacks.
  Their root View's Player-context height becomes flex:1 in
  the sheet; their QueueListHeader is the only reference file
  not ported.
- KEY EXTRACTOR: theirs is the bare track ID; Scraftie's
  queues can hold the same song twice, so the key carries an
  occurrence ordinal among same-ID entries.
- HIGHLIGHT: his glass bevel (glassBevelLight/glassBevelDark
  tokens, correction pass) replaces a plain highlight -
  painted on the row so it travels with it during drags; the
  current state is read through their useCurrentTrackId.
  Rows paint OPAQUE backgrounds on the whole item footprint
  (their construction): the theme's sheet background on the
  item, backgroundRaised on the card. The old row's
  translucent amberWash current-fill is gone - translucency
  in the moving stack was the doubling's paint source.
- SEARCH FILTER: while the header search filters the list,
  the Queue receives the subset as a data override and
  draggable=false (reorder indices must address the full
  queue); the drop-guard the old code needed disappears with
  the drag itself.
- LIBRARIES: package.json gained react-native-drax (^1.1.0)
  and @legendapp/list (^3.9.4), installed with
  `npx expo install`. Both are JS on top of gesture-handler /
  reanimated (already present); no native rebuild required.
  **His install for this pass: `npm install` first (the two
  new packages), then extract the zip, then `npx expo
  start -c`.** ITEM_ROW_HEIGHT (src/configs/styling/
  dimensions.ts, mirroring their constants file's role) is
  70 - our rows' existing footprint.
- WRITER: the copied store is fed by src/player/queuing/
  index.ts's syncQueueFromEngine (deduplicated engine read,
  queue + ID-derived index + source label committed in one
  setState, publish-if-changed) - the role services/
  queue-sync.ts played for the deleted store. reorder.ts is
  the only other writer, exactly as upstream (their store is
  also written by their queuing module and setNewQueue).

### Removed
- src/components/queue-content.tsx's DraggableFlatList
  machinery (DRAG_TUNING, the memoized QueueRow, placeholder
  slots, the per-row overflow menu - their row has no menu:
  tap = play from here, minus icon = remove; the queue-row
  Download action goes with the menu, the downloaded MARKER
  stays), src/store/use-queue.ts, and src/services/
  queue-sync.ts. Exactly one queue implementation and one
  queue store remain. Consumers rewired to the copied store:
  queue-content (list, counter, pinned bar), mini-player
  (useCurrentTrack), player-content (window/index via
  usePlayQueue/useCurrentIndex), player-sheet (sync trigger).
- NOT touched: Item A stationary text (device-verified),
  Item B seekbar, playback-intent.ts and the interruption
  handler, playback.ts's shuffle snapshot machinery (the
  copied store's shuffled/unShuffledQueue fields are carried
  for shape; Scraftie's shuffle still lives there and the
  header re-syncs the store after a toggle).

### Verification
- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on all touched files: 17 errors, 0 warnings,
  only the three pre-existing kinds (react-hooks/
  immutability, react-hooks/purity, react-hooks/
  set-state-in-effect) - no new kinds; every new file
  (Queue/, stores/player/queue.ts, player/, configs/) is
  individually clean.
- Awaiting his device verdict on: queue drags showing one
  solid card with no text doubling (the Drax hover snapshot
  at 0.9 opacity / 1.05 scale over opaque rows); the drop
  landing exactly where the live counter read during the
  drag; the counter and pinned bar holding one song after
  the drop; handle pickup feel at 20 and at 500 songs.

## Copied-queue fix pass (2026-12-08, late evening) - the drag offset and the reverting drop

His device verdict on the copied queue (Aurora, 18 songs,
HOPE playing 3 of 18): the copied queue RUNS, but (1) the
floating dragged row sits about 3 tracks above his touch
point for the whole drag, and (2) the drop puts the track
back in its original place (Dollar Weight dragged around
for ~20 seconds, ended exactly at its original slot, 6th).
Both defects were traced into react-native-drax's
measurement layer (source read in node_modules, drax
1.1.0), where our sheet hosting breaks two assumptions
Jellify's full-screen queue page satisfies. Each defect
below names the broken checkpoint; the commit chain is now
instrumented through the existing playback diagnostics
journal (Settings -> Playback diagnostics, kind
'queue-reorder' / 'queue-sync' / 'queue-probe'), so the
next device session carries the evidence with it.

### Defect 1 - constant drag offset (~3 rows above the finger)

BROKEN CHECKPOINT: drax's one-time root measurement.
DraxProvider captures its root view's on-screen position
exactly once per mount - handleRootLayout, the root View's
onLayout, view.measure() pageX/pageY into rootOffsetSV
(DraxProvider.tsx). Every hover position for the life of
the mount is computed from that single value:
useDragGesture's onActivate/onUpdate set hover =
event.absoluteY - rootOffset.y - grabOffset.y, purely
event-derived otherwise (item measurements never feed the
hover, and grabOffset is the touch point inside the row's
handle, at most one row tall). onLayout does NOT refire
when an ancestor's transform changes - and our provider
lives inside the queue sheet, a Reanimated translateY
container. The provider mounts when the queue first
populates (first engine sync publish), a moment unrelated
to the sheet being open: the sheet is then parked a full
screen down or somewhere mid-spring. Whatever translateY
the sheet held at that one capture is baked into every
subsequent drag as a constant offset. A capture with the
sheet ~210px short of open (the natural sequence: press
play, pull the queue up, the first publish lands while the
sheet is still travelling) yields exactly the observed
constant ~3-row upward float. Jellify never meets this:
their queue is a full-screen page, laid out at rest before
the provider mounts.

FIX: make the one-time capture happen in the open state.
player-sheet.tsx now bumps a queueOpenEpoch when the queue
sheet's open spring SETTLES (a completion callback on the
effect's withSpring to 0, guarded to fire only if the
sheet is still open), and queue-content.tsx keys the Queue
component by that epoch. The DraxProvider therefore
remounts, and re-measures, with the sheet at rest in the
open position before any drag can start. Instrumentation:
the Queue wrapper View measures itself into the journal
('queue-probe', on layout and at every drag start) - the
next session's journal shows the root's true on-screen Y
at drag time (expected: the list top below the header
block, about 150px from the screen top), which either
confirms the capture is now taken at that position or
convicts whatever remains.

### Defect 2 - the drop reverts to the original slot

BROKEN CHECKPOINT (primary): the rows' stored
measurements, raced by the copied initial-scroll props.
LegendList positions rows by transform (absolute, top 0 +
translateY), so drax measures them on its visual path:
storedY = pageY - parentPageY + parentScroll.y
(DraxView.measureWithHandler), where parentScroll is
drax's scrollPosition shared value, fed by the list's
onScroll. Nothing re-measures a row when that value later
changes (useScrollPositionSync only records the offset;
scrolling does not refire onLayout). The copied DraxList
carried Jellify's initialScrollIndex={currentIndex} and
initialScrollOffset={ITEM_ROW_HEIGHT}: mounting already
scrolled to about currentIndex x 70 + 70 (210px, 3 rows,
in the reported session) let rows register and measure
while that initial scroll was landing and before drax's
scroll value synced - a row measured in that window is
stored ~210px too high in content space for the whole
session. Slot detection (getSlotFromPosition over those
measurements), the pending order, the shift targets, and
the snapback target all read the poisoned values: slot
boundaries sit ~3 rows too high, so a drag's final slot
lags the finger by ~3 rows, and a drag whose release lands
inside that bias of its start computes toIndex ==
fromIndex (or takes finalizeDrag's no-reorder path) and
the row snaps back to its original slot - the observed
deterministic revert after long drags around the origin.

FIX: the list mounts at scroll 0, where pageY -
parentPageY == contentY and drax's scroll value is 0, so
row measurements are exact by construction; the two
initial-scroll props are removed (a documented deviation
from the verbatim copy, in the file header). The playing
track is still brought into view: once after mount, the
Queue scrolls to the store's current index through the
list ref DraxList forwards (scrollToIndex), and that
scroll flows through onScroll, so drax's scroll value
tracks it like any user scroll. The settle remount from
Defect 1 also re-runs this, so every open starts from a
clean list whose data is the store's current queue.

BROKEN CHECKPOINT (secondary, closed by construction):
two writers, no serialization. syncQueueFromEngine
(fired by track-change listeners in BOTH player-sheet and
queue-content, plus mounts) shared only an in-flight
promise; a sync whose engine read began before a drop's
TrackPlayer.move could publish after reorderQueue's
commit and restore the pre-move order to the store - its
publish-if-changed guard compared against the store it
was about to overwrite, not against reorder recency. And
reorderQueue itself had no failure handling: a rejected
move or read-back would have left the store unchanged
with no trace, which the list renders as a snap-back.

FIX: one writer at a time. New src/player/queuing/
write-lock.ts is a promise-chain mutex both writers hold
for their whole read-modify-publish sequence (the reorder
commit, the engine sync, and remove-then-resync), so a
sync that starts before a reorder runs after it and reads
the post-move engine state. reorderQueue now journals
every checkpoint - the event's from/to, begin signature +
dragged/current IDs, move ok or FAILED with the error,
the read-back's order signature, the committed signature
+ index - and VERIFIES the read-back against the
permutation the move should have produced, re-reading
once on mismatch before committing. A failed move still
commits the read-back truth instead of rejecting silently.
syncQueueFromEngine journals every actual publish
('queue-sync' with the order signature), so a post-commit
overwrite, if one ever recurs, is visible in the journal
instead of silent.

### Not touched
- Item A stationary text, Item B seekbar, the art-flash
  item (still the next item after this pass), the
  interruption handler and playback-intent.ts. No new
  dependencies. The copied files' seams are unchanged
  beyond the two documented deviations above (initial-
  scroll props, and the reorder's lock + journal +
  verification around Jellify's sequence, which is itself
  unchanged).

### Verification
- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the six touched files: 6 errors, 0
  warnings, all pre-existing kinds in untouched code
  (react-hooks immutability on shared-value writes in
  player-sheet's refreshArtBounds and queueDismissPan,
  purity and set-state-in-effect in queue-content); the
  new file (player/queuing/write-lock.ts) and every
  changed region are clean.
- Awaiting his device verdict on: the grabbed row sitting
  under the finger 1:1, including drags started after the
  list has scrolled; a drop landing exactly where released
  and staying there, with counter, highlight, and pinned
  bar agreeing; and the journal's queue-probe /
  queue-reorder / queue-sync lines confirming the root
  position and the commit signatures on a real drag.

## Seekbar rollback + art-flash pass (2026-12-08, late evening) - the bar returns to 3.0; the previous cover becomes unreachable

Two player items in one pass, both on his orders: the seekbar
rollback he directed at 17:47 ("roll it back to 3.0"), and the
album-art flash he identified at 17:04. The queue was NOT
touched in any way (the copied-queue fix pass had just landed
and awaits his device verdict): no changes under
src/components/Queue/, src/components/queue-content.tsx,
src/player/queuing/, src/stores/player/, or player-sheet.tsx.

### Item 1 - the seekbar is the 3.0 waveform again

- SOURCE: `src/components/waveform-seekbar.tsx` extracted from
  `scraftie-3.0-queue-drag-fix.zip` ONLY. Verified after
  extraction: 2,769 bytes, md5 `1e4646fb619a4aaa015f162a2b906da0`
  (prefix 1e4646fb61, matching the forensics in
  CURRENT_STATE.md). The round-2 zip's rewrite of the same
  file (7,084 bytes, the version sitting on his disk) was NOT
  used, and nothing was reconstructed from memory. A
  normalized diff of the restored file against the extracted
  original confirms the interaction code is byte-faithful:
  React-state scrub ratio, `Gesture.Race(pan, tap)` rebuilt on
  every render, per-move `runOnJS(setScrubRatio)`, seek fired
  from pan onEnd / tap onEnd.
- AUTHORIZED DEVIATION (a) - THEME TOKENS: the 3.0 file's
  hard-coded Vinyl colors (`Vinyl.amber` filled, `'#3A3128'`
  unfilled) are replaced by `useTheme()` reads —
  `theme.amberOnTint` for filled bars, `theme.trackOnTint`
  for unfilled, the same tokens the round-2 rewrite used for
  these same bars. 3.0 predates the three-theme system; the
  hard-coded amber would have been wrong under Aurora and
  Daylight.
- AUTHORIZED DEVIATION (b) - PLACEMENT: the bar is mounted
  where the line sat, as fixed chrome outside the ScrollView
  in player-content.tsx's waveBlock, swapping the SeekbarLine
  usage for WaveformSeekbar with `seed={trackId ?? ''}` (the
  3.0 signature: { seed, position, duration, onSeek }).
  player-content's handleSeek — the round-3 verified seek,
  with its hold, engine polling, and seek-failed journaling —
  is unchanged and now serves this bar.
- REMOVED: `src/components/seekbar-line.tsx` is deleted from
  the tree; no references to it remain anywhere in src/. ON
  HIS SIDE he must delete `src\components\seekbar-line.tsx`
  himself — extract-over does not delete files, and leaving
  it is harmless (nothing imports it) but the rollback's
  intent is one seekbar in the project.
- What this closes: the bar-touch crash (Item B) is closed
  by removal of the crashing component, per his rollback
  order; the crash hunt and the adb-log request are moot
  unless the restored bar misbehaves. Known going in (the
  honest caveat already given to him): the 3.0 bar is the
  least-bad known state, not a flawless one — the same code
  drew a "does not hold position" complaint one build later
  in the fix-pass era. The crash was the worse defect; the
  trade stands as ordered.

### Item 2 - the album-art flash: previous cover unreachable

- HIS RULING: on a track change the art briefly shows the
  PREVIOUS song's cover for "a fraction of a fraction of a
  second"; once the new track commits, the previous cover
  must not appear at all, not even for one frame.
- MECHANISM FOUND (in player-content.tsx's ArtPanel — the
  only artwork Image in the player): the sliding strip's
  panels are keyed by POSITION (`key={offset}` for
  -1/0/+1), so the strip's three Image elements are
  permanent fixtures. On a track change, `windowTracks`
  re-derives around the new index and the slide offset
  resets to rest; the CENTER panel's Image — the same
  element that had been painting the old cover — received
  the new track's URI as a swapped `source`. React Native's
  Image does not blank on a source swap: on Android
  (Fresco) it keeps the currently displayed bitmap on
  screen until the replacement has loaded and decoded,
  with the default 300ms fade on top. So for a sub-second
  window after the commit, the centered, on-screen element
  was still painting the previous cover — the new -> old
  -> new flash: the slid-in side panel showed the new cover
  during the slide, then at settle the center element
  re-showed the old one until its new bitmap arrived. Two
  aggravators in the same component: ArtPanel built a fresh
  `source={{ uri }}` object literal on every PlayerContent
  render (progress ticks included), re-setting the native
  source each time — the pattern the mini player's comment
  already documents as a flash source — and ArtPanel was
  not memoized, so it re-rendered on every tick.
- FIX (all inside ArtPanel; the slide machinery, the window
  derivation, and the stationary text controller are
  untouched): the Image is now KEYED BY ITS ARTWORK URI
  (`key={source.uri}`). A cover change therefore unmounts
  the old Image in the same render commit and mounts a
  fresh one, which paints only the panel's background
  until the new bitmap decodes — no live element holds the
  previous bitmap, so no frame can display it. The source
  object is memoized per URI (`useMemo`), ArtPanel is
  wrapped in `memo` (its props — store track, sizes,
  theme-memoized styles — are stable across progress
  ticks), and `fadeDuration={0}` makes the new cover appear
  the instant it decodes instead of crossfading in.
- EDGE CASE, by construction: consecutive tracks sharing
  one cover (same album) share the URI, so the key is
  unchanged and the element persists — and the cover it
  shows IS the new track's cover, so the acceptance rule
  holds there too.
- ACCEPTANCE: at the moment a new track becomes current,
  no rendered element can display the previous track's
  cover: the only element that ever held that bitmap is
  unmounted in the commit that makes the new track
  current.

### Not touched
- The queue, entire (see the fence list at the top of this
  section) — including the queue-settle counter wiring in
  player-sheet.tsx, which this pass did not open.
- Item A stationary text: behavior, constants, and the
  single fade controller exactly as the correction pass
  left them.
- The interruption handler and playback-intent.ts. No new
  dependencies.

### Verification
- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the two touched code files:
  waveform-seekbar.tsx is CLEAN (0 errors);
  player-content.tsx has 11 errors, all in the three
  pre-existing kinds (react-hooks/immutability 6,
  react-hooks/set-state-in-effect 4, react-hooks/purity 1),
  all in untouched tint-fade / text-fade / seek-hold code —
  none in the changed regions (ArtPanel, the seekbar
  import, the waveBlock mount). No new error kinds.
- Awaiting his device verdict on: the restored waveform bar
  (taps and drags seek, no crash on repeated touches), and
  track changes with no flash of the previous cover at any
  speed, swipe or button.

## Queue visual fix pass (2026-12-08, night) - the disappearing selection: a re-render storm, cell recycling, and one translucent hover

### The verdict this answers

Device verdict on the copied-queue fix pass (his video,
2026-12-08 18:16, The Eminem Show, 38 tracks, White America
playing): the drag is FUNCTIONALLY FIXED - he dragged the
playing song from the top of the queue to the very bottom,
the counter followed live the whole way (1 -> 2 -> 3 -> 5 ->
9 -> 10 -> 19 -> 21 -> 25 -> 27 -> 35 -> 38 of 38), and the
drop stuck at the bottom. His words on what remains: "the
selection just disappears and gets glitchy when I am moving
it."

Frame evidence (the 25.9-second recording extracted at
2 fps and read frame by frame; the grey circle is his touch
indicator):

- ~5-7s: the drag starts, the counter already reads "2 of
  38" (the JS thread is alive, the header is updating), but
  the ENTIRE list area is blank for ~2 seconds - every row
  and the dragged row gone, his touch circle moving in the
  empty area. Header, search, chip, and pinned bar remain.
- ~9.5-10s: blank again for ~1s, exactly at the next slot
  change (counter 2 -> 3); rows return with White America
  at slot 3.
- ~11-13s: rows render with a GAP - one shifted slot sits
  empty (Cleanin' Out My Closet missing from its slot).
- ~14-18s (auto-scroll phase): the layout and pending
  order are correct, but the DRAGGED ROW IS MISSING at his
  finger; the pending slot sits as an uncovered hole (one
  full-resolution frame: Business, Cleanin', Square Dance,
  an empty slot with his touch circle at its handle
  position, then The Kiss, Soldier; counter "4 of 38" - the
  hole's own index). During fast scroll, multiple gaps.
- The drag never breaks: slot detection, the shifts, the
  counter, and the final commit all keep working while the
  visuals fail. The drop lands at 38 and sticks.

### Mechanism 1 (primary): the live counter re-renders the whole list on every slot change

This is the integration-unique defect - Jellify's queue
never re-renders during a drag, and ours did, by design of
the live counter.

The chain, verified in the installed sources
(react-native-drax 1.1.0, @legendapp/list 3.9.4):

1. queue-content.tsx passed its three drag callbacks to
   Queue as INLINE ARROWS - a new identity on every render.
   QueueContent re-renders on every slot change, because
   onDragPositionChange setStates the hover index that the
   header counter reads (the live counter is his
   requirement, ruled with the Musicolet reference).
2. Queue is not memoized, so every counter update
   re-rendered Queue -> DraxList -> useSortableList, which
   builds a FRESH `sortable` object per render.
   SortableItem is React.memo, but a fresh `sortable` prop
   defeats the memo: every row re-rendered on every slot
   change.
3. Every row re-render rebuilds its DraxView's `onMeasure`
   closure, which is a dependency of the DraxView
   registration effect: EVERY ROW RE-REGISTERS AND
   RE-MEASURES on every slot change. The measure callbacks
   are asynchronous native calls.
4. The measurements themselves are the fragile part. For
   LegendList's transform-positioned cells, drax's
   measureLayout returns 0 (its own hallmark check), so it
   falls back to measure() - the VISUAL position, which
   includes LegendList's translateY AND the row's animated
   shift-spring position AND the current scroll - then
   subtracts only the TARGET shift (not the spring's
   current position) and adds drax's own scrollPosition
   shared value, which syncs from onScroll events and lags
   the auto-scroll's 250ms jumps (each jump is 20% of the
   container height, ~140px, about 2 rows). A row measured
   mid-storm can be stored off by the spring residual plus
   up to a full jump.
5. Drax's shift math consumes those measurements whole:
   computeShiftsForOrder returns undefined if ANY item's
   measurement is missing (stale shifts persist), and
   getSlotFromPosition bails to the current index if any
   original item is unmeasured.

So each slot change fired a re-measure storm into a list
whose rows were mid-spring and mid-auto-scroll. The ~2s
total blank at drag start is the storm at its worst (cold,
~34 mounted cells measuring at once, plus the hover
mounting); the ~1s blank at the second slot change is the
same storm recurring; after that the storm partially
settles per change and presents as gaps and doubling
instead (mechanism 3). The header counter updating DURING
the blanks is the tell that this is a render/measurement
failure, not a freeze and not a remount: a provider
remount would have killed the gesture state and the
pending order, and the drop could not have committed at
38.

Ruled out by the same evidence: the sheet-settle remount
key. queueOpenEpoch changes only in the queue spring's
completion callback; nothing during a drag touches it, and
drag continuity (above) proves no remount occurred.

### Mechanism 2: the dragged cell gets recycled during auto-scroll

LegendList 3.9.4's default drawDistance is 250px, and its
effective draw distance starts at 50px and prewarms upward
after mount. A 38-row queue at 70px rows mounts roughly
the viewport plus that margin - not the whole list. When
a cell's item leaves the draw window, LegendList REASSIGNS
the container to another item.

Drax's side of a reassignment: the cell's DraxView
re-registers with the NEW item's payload under the SAME
view id (useSpatialIndex.registerView is idempotent in
place - it preserves the entry and swaps its props), so
the registry's dragged entry now describes a different
song; and the cell's viewId shared value still equals the
dragged id, so SortableItem keeps WHATEVER THE CONTAINER
NOW SHOWS at opacity 0. The hover's hit-testing reads
spatial-index entries through per-view index values
captured once at mount; a true unmount splices the index
and shifts every later entry, and those captured values
are never updated.

That is the auto-scroll phase in the frames: the drag
logic (slot detection, shifts, counter) survives on the
measurements it still holds, but the dragged row's visual
anchor is gone - the hover is absent for most of the
phase and the pending slot sits as an uncovered hole
exactly where his finger is.

### Mechanism 3: corrupted measurements stack rows (the doubling) and vacate slots (the gaps)

With mechanisms 1 and 2 feeding drax visual measurements
taken mid-spring and mid-jump, computeShiftsForOrder
places a mis-measured row onto its neighbor's slot - two
rows painted on one slot, text superimposed (the doubling
in his description) - and leaves the row's own slot empty
(the gaps; the ~11-13s frame's missing Cleanin' Out My
Closet fits a one-row, 70px, measurement error with the
row shifted under the dragged row). The fix does not patch
the math; it removes the conditions: measurements are now
taken once, at rest, and never retaken mid-drag.

### The compositing question (his added line of inquiry) - answered separately

He reports an app-wide merge on navigation (screens
visible through each other while the next loads) and
suspected one compositing cause behind the queue's
disappearing rows too; he also corrected the theme theory
himself (2026-12-08 18:30): "It's not the design, I've had
this issue with the original theme." Checked structurally,
theme-independently:

- Row paint is OPAQUE in every theme. track.tsx fills the
  row footprint with `background` and the card with
  `backgroundRaised` - plain hex in all three palettes
  (Midnight #0A0908 / #14110D; Aurora #071A26 / #0B2A3C;
  Daylight #F7F1E5 / #FFFDF7). The translucent tokens
  (Aurora's glass-strength backgroundElement /
  backgroundSelected) appear only in thumbnail placeholders
  and the pinned bar's mini art - never in a row fill, and
  the one historical translucent dragged-card fill was
  already replaced by the opaque dragSurface token in the
  fix pass (that token is not used by the copied row,
  which paints the two opaque fills above).
- The layer stack has NO opaque backing of its own:
  queue-content's container is 'transparent', the Queue
  wrapper View paints nothing, DraxProvider / DraxList /
  LegendList paint nothing - and the queue SHEET beneath
  them all paints opaque `background` (player-sheet.tsx).
  So a cell that is dropped, recycled, or not repainted
  shows the sheet's flat background color: a clean blank,
  identical in kind under every theme. That is exactly
  what the blank frames show - an empty area in the
  sheet's color, NOT the player or library ghosting
  through. The queue's blanks are cells not rendered
  (mechanisms 1-3), not layers failing to composite; the
  transparent stack only decides what a miss LOOKS like.
- His navigation merge is a different surface with a
  different stack (screens painting their backgrounds
  late over a retained previous screen) and is already
  briefed as its own pass. It is not the queue's
  mechanism: beneath the queue list sits the opaque queue
  sheet, not another screen.
- ONE translucency WAS implicated, in the doubling:
  drax's hover style (verbatim from Jellify) renders the
  dragged row at opacity 0.9. The dragged row was 10%
  translucent, so the row beneath ghosted through it as it
  passed - a real contributor to the superimposed-text
  look centered on the dragged row. Fixed below.

### The fix

Queue rendering only; the commit logic, write lock, and
journaling from the fix pass are untouched.

1. src/components/queue-content.tsx - the three drag
   callbacks are now useCallback-stable (they only call
   setState functions), the filtered list is memoized, and
   the <Queue> element is memoized on [listEpoch,
   queueData, filtering, the stable callbacks].
   QueueContent still re-renders per slot change for the
   live counter, but React now skips the list subtree
   entirely - the storm's trigger is gone. This also stops
   track-change and playback-state re-renders from
   re-rendering the list while the queue is open.
2. src/components/Queue/index.tsx - for queues up to 80
   rows, drawDistance covers the whole content
   (data.length x ITEM_ROW_HEIGHT), so no cell ever leaves
   the draw window during a drag: no reassignment, no
   mid-drag re-measure, the dragged cell keeps its
   identity. Longer queues keep the previous platform
   behavior. (LegendList prewarms its effective draw
   distance over the first ticks after mount; the
   sheet-settle remount means a drag starts on a settled
   list, and the pin below covers the dragged cell
   regardless.)
3. src/components/Queue/index.tsx - the dragged item's
   DATA index (identity lookup at drag start) is pinned
   via LegendList's alwaysRender for the drag's duration
   and cleared at drag end. This is the protection for
   queues over 80 rows. With duplicate songs, indexOf
   pins the first occurrence; the full draw covers queues
   up to 80 rows regardless.
4. src/configs/styling/drax.ts - hover opacity 0.9 -> 1
   (documented deviation in the file; Jellify's 1.05 scale
   lift kept). The dragged row is now fully opaque.
5. Probes: queue-mount / queue-unmount journal entries
   and a dragend queue-probe. If a defect survives, the
   next diagnostics export discriminates: mount entries
   between a dragstart and a dragend probe would convict
   a remount; their absence points at recycling in a long
   queue.

Stated plainly: for queues over 80 rows, fixes 1, 3, and
4 apply, but drax's visual-measurement race against the
auto-scroll is a library interaction that can still, in
principle, misplace a row there. The reported case (38
rows) is fully covered by the full draw.

### Observed, out of scope (pre-existing, not touched)

- The header counter flickers during the drop commit
  (frames at ~21.5s and ~23s read "3 of 38" while his
  finger is still down and after, before settling at "38
  of 38"). That is the store's commit publication, which
  this pass was fenced off from; it predates this pass
  and is unchanged by it.
- One frame at ~7.5s shows a lone White America row with
  the counter flickering to "1 of 38" mid-blank -
  consistent with the hover visible alone during the
  storm's recovery; not separately mechanized.

### Not touched

The seek bar (waveform-seekbar.tsx stays restored,
seekbar-line.tsx stays deleted), the stationary text, the
art panels, the queue store's commit logic and the write
lock, the interruption handler, playback-intent.ts. No
new dependencies.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the three touched files:
  queue-content.tsx has 2 errors, both pre-existing kinds
  in untouched code (react-hooks/purity on the Date.now
  end-label, react-hooks/set-state-in-effect on the
  refreshChrome effect); Queue/index.tsx and drax.ts are
  clean. No new error kinds.
- Awaiting his device verdict on: a long drag of the
  playing song through the 38-song queue - the dragged row
  stays visible under the finger for the whole drag, the
  other rows stay rendered (no whole-list blanks), no
  doubled or overlapped rows, and no functional
  regression: the drop commits where released, the
  counter follows the playing slot live, highlight and
  pinned bar agree.

## Now-playing publication pass (2026-12-08, night) - one record, by playback ID, published once

His directive (2026-12-08 18:23): "It needs to look like
this, with preloaded metadata, based on their playback ID,
I think that's the issue, not caching the metadata
beforehand. If this isn't the issue, then the issue lies
in the way the transition works, but to be honest, this
whole application is doing this." Frame evidence behind
it: on track changes the art and format line moved
immediately, the title/artist/album text landed ~2s
later, the pinned bar trailed ~2s with no fade design to
excuse it, and the queue header counter trailed ~1s
behind a queue tap. This section leads with the audit, as
ordered: which hypothesis the CODE supports, per surface.

### The audit - where each surface's track data came from, and when it moved

- PLAYER ART (ArtPanel window) and PLAYER PILL ("Playing
  X of Y"): derived in player-content from the queue
  store's queue + currentIndex. The store's index was
  written ONLY by syncQueueFromEngine, which ran on the
  track-change event and then awaited a FULL getQueue()
  re-read (the whole queue, up to 500 track objects across
  the bridge, deduplicated but never instant) plus
  getActiveTrack(), under the write lock, before its one
  setState. The art therefore moved one bridge round trip
  (or a lock wait) after the engine's change - the fastest
  of the store-fed surfaces, and still not the change's
  own tick.
- PLAYER TITLE / ARTIST / ALBUM: rendered from
  `settledTextTrack`, a SEPARATE state owned by the text
  controller, which by design (his round-2 numbers:
  SHEET_TUNING.textSettleMs 1000 + textFadeMs 750 out +
  750 in) did not even BEGIN to change until 1s after the
  change, and swapped the words ~1.75s after it. This
  surface presented the previous track's data as current
  for the longest window of any surface, on every change,
  on every path.
- FORMAT LINE: `getTrackMeta(useActiveTrack().id)` - the
  track-meta map in services/playback.ts, filled for EVERY
  track synchronously by resolveTrack when the queue was
  built. A preloaded, ID-keyed, synchronous lookup fed by
  RNTP's own event hook. This surface was already built to
  his model, and it was the one that moved first in his
  recordings.
- POSITION / DURATION LABELS: useGuardedProgress resets
  to {0, the new track's own duration from its record} in
  the track-change commit - ID-stamped polls, honest zero,
  never another track's numbers. One defect found here:
  formatDuration(0) returned '' (its guard conflated 0
  with missing), so the elapsed label rendered BLANK from
  the change until the first poll landed a nonzero
  position - the blank left label in his frames, up to
  ~1-2s when polls were crowded.
- PINNED BAR (queue sheet) and MINI PLAYER (library):
  both read the store first (useCurrentTrack) - the mini
  player's `?? useActiveTrack()` fallback only applies
  before the store's first-ever publish, so once anything
  had published, both bars were pinned to the store's
  clock: the event + lock + full-queue re-read pipeline
  above. The pinned bar has no fade, no settle, no
  decoration of any kind; its filmed ~2s trail is the
  pipeline's latency, undiluted.
- QUEUE HIGHLIGHT: rows subscribe to useCurrentTrackId -
  the same store publication, the same clock.
- QUEUE HEADER COUNTER: the store's currentIndex (plus
  the ephemeral drag derivation during drags) - same
  clock. After a queue TAP the app already held everything
  synchronously: the row's index and the full record at it
  (controls.skip received the index; the record sat in the
  store's queue). It published nothing at tap time and
  waited for the engine event + pipeline: the filmed ~1s
  counter trail.
- (For completeness: library row playing-indicators in
  library-ui.tsx and album/[id].tsx read useActiveTrack
  directly - the engine hook's own clock, never the
  store's; they were not part of the complaint and are
  unchanged.)

### Verdict on his two hypotheses

BOTH are true, each about different surfaces, and the
code says so plainly:

- His PRIMARY hypothesis (metadata not preloaded /
  resolved late) is right about the PUBLICATION, with one
  refinement the code forces: the metadata itself was
  never fetched late. Every queued track's full record sat
  in the store's queue from the moment the queue was
  built; the format facts sat in the track-meta map; the
  PlaybackActiveTrackChanged event payload itself carries
  the new track AND its index (RNTP 4.1.2
  PlaybackActiveTrackChangedEvent: { index, track,
  lastIndex, lastTrack }). What was late was the COMMIT:
  the store re-derived its index only after re-reading the
  entire engine queue it already held, under a lock, on
  the far side of the event. The pinned bar - no
  choreography anywhere near it - trailing ~2s is the
  proof that this latency, not any single screen's
  transition, was app-wide. His "this whole application is
  doing this" was the accurate summary.
- His FALLBACK hypothesis (the transition) is true of
  exactly one surface, by design: the player text's
  1s quiet hold + out/in fade stacked a further ~1.75s on
  top of the pipeline's latency and produced the most
  visible mismatch (new art, old words). The choreography
  was not hiding a metadata problem; it was a second,
  independent delay, and the larger of the two for the
  text block specifically.

And the preload he asked for mostly already existed
(track-meta map; full records in the store; the three
art panels always mounted, so neighbor covers are
decoded before a skip). What was missing was never the
data - it was a publisher willing to commit it by ID at
change time. That is what this pass builds.

### The changes

1. ONE ATOMIC NOW-PLAYING RECORD
   (player/queuing/index.ts). New `commitNowPlayingById`:
   given the newly active track's playback ID, derive its
   position by lookup against the queue the store already
   holds and publish the index in the SAME tick - no
   engine reads. All store-fed surfaces (window/panels,
   pill, text, pinned bar, mini player, highlight,
   counter) read that one store, so the single setState
   moves them in one commit; art and title can only ever
   describe the same song. Callers: player-sheet's central
   track-change listener and queue-content's listener both
   commit from the EVENT's track (idempotent - the second
   finds the index already correct and publishes nothing);
   player/controls' `skip` commits at TAP time from the
   tapped row's record; services/playback's `playSongs`
   now publishes the queue it just built via the store's
   own setNewQueue (queue + start index + source label in
   one commit) instead of leaving the store to discover
   the new queue from an engine re-read.
   syncQueueFromEngine is demoted to RECONCILER: still the
   only writer of the queue ARRAY (queue starts it did not
   see, remote mutations, drift), still locked, still
   publishing only on change - and now guarded: a sync
   whose reads began before an instant commit landed
   re-reads the active track once before deriving, so it
   can never publish the previous song over an instant
   commit (journal kind 'queue-sync': "instant publish"
   entries mark the new commits).
2. THE TEXT COMMITS WITH THE RECORD (player-content.tsx).
   The settle controller is deleted entire: no
   settledTextTrack, no quiet timer, no out/in phases, no
   SHEET_TUNING.textSettleMs consumer (the constant stays
   in player-sheet with a RETIRED comment). The stationary
   block renders the live center track - hoisted beside
   the window derivation and now also the source for the
   format line's meta lookup and the duration fallback,
   so every displayed field in the screen reads the one
   record. The only decoration kept is a melt-IN: at the
   change commit the block's opacity restarts at 0 and
   fades to 1 over textFadeMs (0.75s, his number) - the
   new words are present from the commit, never preceded
   by the old song's words at any opacity; a skip run
   re-triggers the melt per change. Art panels and the
   tint backdrop are untouched (the keyed-image fix
   stands; the tint melt was already commit-anchored).
3. PRELOAD, stated as built: window records resolve by
   lookup from the store's queue (previous/current/next
   are array reads); queue taps resolve from the store's
   objects synchronously; format facts resolve from the
   track-meta map filled at queue build. No change-path
   surface performs a fetch anymore; the sync's full-queue
   read still exists, off the critical path, as the
   reconciler.
4. DROP-COMMIT COUNTER FLICKER (player/queuing/
   reorder.ts; folded in from the queue visual pass,
   which observed 38 -> 3 -> 38 and named it a
   publication-ordering defect). Mechanism, from the code:
   the drop's first store publication waited for
   TrackPlayer.move + getQueue() read-back (two bridge
   round trips), while queue-content cleared its ephemeral
   drag state at drag end - so for that gap the header
   counter fell back to the PRE-drop committed index (the
   dragged song's original slot, 3) before snapping to the
   drop slot (38) when the commit landed. Fix, in the
   store layer as fenced: the reorder now publishes the
   drop's deterministic permutation OPTIMISTICALLY -
   synchronously at the start of the locked section,
   queue + ID-derived index in one setState - so the store
   already carries the drop's outcome when the drag state
   clears. The engine move and verified read-back still
   run and still win on disagreement; when the read-back
   confirms the optimistic publication (same signature,
   same index), the commit publishes NOTHING further -
   exactly one publication per drop in the normal path.
   The verify's index is derived from the store's CURRENT
   anchor track, so a track change landing mid-commit
   cannot be stomped by the reorder's older anchor.
   Journal: 'queue-reorder' gains "optimistic publish" and
   "verified - no second publish" entries.
5. formatDuration (lib/subsonic.ts): 0 renders "0:00";
   only null/undefined/negative/NaN render ''. The
   elapsed label no longer blanks at a track's start.

Fences kept: Queue/index.tsx, Queue/components/track.tsx
and configs/styling/drax.ts untouched (the drop fix lives
in player/queuing/reorder.ts); the seek bar stays the
restored 3.0 waveform (seekbar-line.tsx stays deleted);
the art panels' keyed-image mechanics untouched;
playback-intent.ts and the interruption handler
untouched; no new dependencies.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the eight touched files: 15 errors,
  ALL in the three pre-existing kinds
  (react-hooks/immutability on shared-value writes,
  react-hooks/purity on Date.now, react-hooks/
  set-state-in-effect), every one on an untouched line;
  the five non-component files (queuing/index.ts,
  queuing/reorder.ts, controls.ts, services/playback.ts,
  lib/subsonic.ts) are clean, and no flagged line falls in
  this pass's changed regions. No new error kinds.
- Changed files: src/player/queuing/index.ts,
  src/player/queuing/reorder.ts, src/player/controls.ts,
  src/services/playback.ts, src/components/player-sheet.tsx,
  src/components/queue-content.tsx,
  src/components/player-content.tsx, src/lib/subsonic.ts,
  plus IMPLEMENTATION_NOTES.md and CURRENT_STATE.md.
- Awaiting his device verdict on: skips (buttons, swipe),
  queue taps, and natural advances - art, title, format
  line, pill, pinned bar, and counter all change in the
  same instant, the new text melts in without the old
  song's words ever showing after the change, the elapsed
  label reads 0:00 at a track's start instead of blank,
  and a queue drop (the playing song dragged to the
  bottom, as in his test) settles the counter on the drop
  slot with no flicker through the original slot.

## Claude animation experiment (2026-12-08, night) — the stack's own animation, tried alone

At his direction ("Let's try what Claude suggested first. I'm
tryna see something."), the full navigation pass was STOPPED
mid-flight so the outside review's Issue 5 first suspect could
be tried in isolation, on top of the publication build, with
nothing else changed.

### What the stopped pass had left behind (all reverted)

The stopped builder had already: set the Stack's animation to
'slide_from_right' with a themed contentStyle and a navigation
ThemeProvider in src/app/_layout.tsx; extended
src/components/screen-background.tsx with a per-screen
ScreenBackdrop and painted it into 18 screen files (index,
albums, artists, album/[id], artist/[id], playlists,
playlist/[id], radio, recently-added, recently-played, search,
section/[key], downloads, profile, player, queue,
notification.click) plus edits to app-drawer.tsx,
connect-form.tsx, and services/home-sections.ts; added
src/components/skeleton.tsx (the skeleton set); and added a
build stamp (src/constants/build.ts + a Settings row). NONE of
it is adopted. Every touched file was restored byte-for-byte
from the publication delivery zip
(scraftie-publication-pass-2026-12-08.zip, sealed before the
navigation pass was dispatched), the two added files were
deleted, and the tree was verified byte-identical to the zip's
src/ before the experiment was applied. This notes file had
not yet been touched by the stopped pass. The full navigation
pass (opaque screen roots, skeletons, drawer, stamp) is to be
re-dispatched later, informed by this experiment's result.

### The Stack config: before and after

BEFORE (the publication build, and every build before it):
the Stack set NO animation at all — screenOptions carried only
headerShown: false and contentStyle
{ backgroundColor: 'transparent' } — and there was no
navigation ThemeProvider. So react-native-screens ran its
Android default enter animation, which fades the incoming
screen in from alpha 0: the incoming screen, background
included, is translucent for the whole transition no matter
what any screen paints (Claude's first suspect for the
navigation screen merge), over a transparent card.

AFTER (this experiment, the ONLY change, one file,
src/app/_layout.tsx): animation: 'none' (no alpha component);
contentStyle backgroundColor is the active theme's background
token; and a ThemeProvider hands React Navigation a theme
whose colors.background is that same token (DarkTheme/
DefaultTheme base by palette brightness). Both follow theme
switches through the layout's existing pattern: RootLayout
already re-renders on theme change via useTheme (the same
re-render that drives the root view's background color and the
status bar style). No screen files, no components, no
skeletons, no build stamp, no dependencies.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint src/app/_layout.tsx`: clean, no errors at all.
- Final tree vs the publication build: exactly ONE file
  differs, src/app/_layout.tsx, with exactly the change above.
- Awaiting his look: navigate around on this build. If the
  merge dies with the stack's own fade removed, the animation
  was the merge (or its largest half). If it survives intact,
  the alpha theory is dead at the stack level and the
  re-dispatched navigation pass leads with the screen roots.

## Follow-up pass (2026-12-08, night) - Claude's deep dive + the race audit, nine items

Sources: Claude's code review of the publication-build bundle (relayed by
the user 2026-12-08 19:03) and our own read-only race audit of the
publication code (same night). Per-item dispositions below; every item was
checked against the code before it was touched.

### Item 1 (Claude, Issue 4) - art strip reset timing: APPLIED AS SPECIFIED

player-content.tsx reset `artSlideX.value = 0` inside its
PlaybackActiveTrackChanged listener, the moment the engine event arrived.
The event and the store's index commit are separate publications, and when
the reset won the race the strip snapped to rest while the panels still
showed the old window: the previous cover sat centered for a frame. The
reset now lives in a useLayoutEffect keyed to the store's current index
(qActiveIndex), so it runs in the very commit that renders the new window,
before that commit paints. The listener keeps its other housekeeping
(lyrics reset, repeat/shuffle re-reads, slide-lock release). NOT done, by
design: no strip redesign. If a one-frame flash ever survives this, the
remaining suspect is the reset-based strip design itself, and a no-reset
strip is a separate decision for the user.

### Item 2 (Claude, backdrop flicker) - APPLIED EXACTLY, REASONING VERIFIED FIRST

commitFade set the committed tint and immediately zeroed fadeProgress,
dropping the overlay to invisible before the committedTint state had
rendered: one frame of the OLD base color with no overlay, the filmed
revert-then-snap. Verified in the crossfade effect: its resting branch
(resolvedCenterTint === committedTint) already resets fadeProgress to 0
after the base commits. The line in commitFade is deleted (and its now
unused dep); the overlay stays at full opacity, painting exactly the
incoming color, until that reset lands.

### Item 3 (race audit item 5) - backdrop onto the record's clock: APPLIED

The backdrop's target tint came from ONE untagged state slot fed by an
async getColors sample keyed on the engine's active track: after a commit,
the target was whatever the last resolved sample happened to be. Now:
samples live in a URI-keyed cache (tintByUri state + an in-flight set);
the store-derived window's artwork (previous, current, next) is preloaded
by an effect that fires whenever the window changes, which includes the
queue-build commit (setNewQueue) and every track-change commit, so for
window tracks the center's tint is in hand in the same commit as every
other surface; and resolvedCenterTint reads the CURRENT RECORD's artwork
(the store's live center track, falling back to the engine track) against
that cache. An uncached URI (a cold jump to a far track) resolves to the
theme base while its sample flies - never to the previous track's color -
and melts again when the sample lands (the pre-existing second melt). A
sample only ever writes its own URI's slot, so the old effect's
cancellation guard is superseded by construction: there is no shared slot
for a late sample to be misattributed through. One decode per artwork,
however often it enters the window (the getColors native cache flag is
unchanged).

### Item 4 (Claude, text blink) - APPLIED AS SPECIFIED

The title melt trigger was a passive useEffect: it ran after the commit
painted, so the new title could sit at full opacity for one frame (the
previous melt had left the shared value at 1) before the fade restarted.
The trigger is now a useLayoutEffect on the live center ID - same
first-track exemption, same timing values - so the opacity is back at
zero before the new words can be drawn.

### Item 5 (race audit hole 3) - queue-tap skip serialized: APPLIED

controls.skip read the tapped index against the store at tap time and
posted TrackPlayer.skip immediately, outside the write lock: a tap during
a drop's lock wait resolved against the pre-drop order and the engine
played a different song than the row tapped. The skip now captures its
target's identity at tap time (song ID + entry ID), takes
withQueueWriteLock, re-resolves the target's index inside the lock
(entry ID first, song ID as fallback), commits now-playing with that
index as the hint, and only then posts the engine skip. If the tapped
entry has left the queue, the skip does nothing rather than guess. The
deadlock rule is kept: nothing inside the locked section calls the public
syncQueueFromEngine (the commit only setStates; the engine skip is not a
store writer). On an idle lock the whole thing still runs in the tap's
own tick for practical purposes.

### Item 6 (race audit hole 4) - abort reconciliation: APPLIED (via registry)

If the reorder's read-back threw, the catch only journaled `aborted` and
left the optimistic order standing with nothing scheduled to heal it. The
catch now sets a flag, and after withQueueWriteLock resolves, the reorder
requests a reconciliation. The request goes through a small registry in
write-lock.ts (registerQueueReconciler / requestQueueReconcile) rather
than a static import of ./index: queuing/index re-exports the reorder, so
a static import either way closes a module cycle; queuing/index registers
its public sync at load instead. If nothing has registered yet, the
request is a no-op and the next natural sync heals the state, as before.

### Item 7 (Claude, duplicate songs) - entry IDs: APPLIED

The store now carries queueEntryIds, a parallel array giving every queue
ENTRY a unique ID (minted at setNewQueue; the engine never sees them).
A shared helper, reconcileQueueEntryIds, derives a newly adopted queue's
IDs from the entries it replaces (same-position match first, else the
nearest unused entry with the same song ID, else a fresh mint), so
identities survive the reorder commit, the engine sync, and removals.
Anchor resolution is entry-exact on every path: commitNowPlayingById
takes the engine event's index as a hint (both sheets' listeners now pass
event.index) and uses the entry there when it is the named track; the
sync prefers the engine's own active index (getActiveTrackIndex) the
same way; the reorder's optimistic publish permutes the entry array
positionally and follows the playing ENTRY through the move arithmetic
for its index, and its final publish resolves the anchor by entry in the
reconciled read-back; the queue-tap skip (item 5) re-resolves by entry
ID. Playback ID remains the identity for everything except this
disambiguation. The counter and highlight needed no changes: both derive
from the store's currentIndex, which is now anchored on the right entry.

### Item 8 (Claude, lost sync) - order generation guard: APPLIED

write-lock.ts hosts an order generation counter, bumped by every engine
queue mutation: queue build (playSongs), shuffle on/off (before and after
the moves - Claude's named case, since shuffle rewrites the engine order
without taking the lock), reorder, removal, and radio's wholesale
replacement. syncQueueFromEngineLocked snapshots the generation before
its reads; a mismatch afterward discards the read, journals the discard,
and flags another pass. The public syncQueueFromEngine now loops (at most
3 passes) until no extra pass is flagged, so the shared in-flight promise
a concurrent caller receives covers the extra pass instead of resolving
on the stale read; removeItemFromQueue drains the flag after its own
lock releases.

### Item 9 (Claude, delayed drop) - EVALUATED, NOT APPLIED

Claude's observation is accurate: the reorder's optimistic publish waits
for the write lock, so a slow sync delays the drop's visible commit. The
publish was NOT moved ahead of the lock, for two reasons. (1) The audit's
item-2 protection is the lock spanning publish-through-verify: an
optimistic publish issued before the lock can be overwritten by an
in-flight sync publishing the pre-move engine order over it - the sync's
instant-commit guard protects the active index, not the order - which
reintroduces exactly the publication flicker class the publication pass
removed. (2) Positional corruption: the reorder's from/to indices are
only meaningful against the store order at the drop moment; a second
drop's optimistic publish landing between this drop's state capture and
its locked section would make those indices address the wrong entries.
The lock's FIFO order is what keeps the indices meaningful. The cost of
staying inside is bounded by one sync's engine read (a getQueue plus
active-track reads). If device evidence ever shows drop latency hurting,
the safe lever is shortening the sync's read, not unlocking the publish.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the ten touched files: 13 errors, all in the three
  pre-existing kinds (react-hooks/immutability, react-hooks/purity,
  react-hooks/set-state-in-effect) and all on pre-existing code, except
  the relocated artSlideX write (item 1), which carries the same
  immutability kind its listener location did. One new-kind error the
  pass briefly introduced (a ref mirror written during render in the
  item-3 cache) was caught and fixed before delivery; the queuing layer,
  controls, store, and playback service are clean.
- Awaiting his device verdict. Suggested checks: rapid back-and-forth
  swipes on the player (items 1, 2, 4: no old cover centered, no backdrop
  revert, no full-opacity title frame); a queue containing the same song
  twice, playing the second copy (item 7: counter and highlight sit on
  the second copy); a queue tap fired immediately after a drag drop
  (item 5); shuffle toggled while the queue sheet is open (item 8).

## Queue list fix pass (2026-12-08, night) - the scroll blank, the container pool, and the opacity warning flood

Two defects, both device-evidenced on the follow-up build (his videos and
logcat, 2026-12-08 19:47-19:50). Built and awaiting his device verdict.

### Defect 1: the queue list blanks during plain scrolls; LegendList container starvation

Evidence: scrolling a 50-song queue, the entire row area blanked for about
a second, then repopulated (header, search, chip, and pinned bar stayed).
Logcat carried the installed @legendapp/list 3.9.4's own warning twice:
'No unused container available, so creating one on demand... estimatedItemSize
being too large', with debugInfo numContainers 33-34, numContainersPooled 39,
numNeeded 11-13, stillNeeded 10-11.

The row-height arithmetic (derived from the row's layout, not guessed):

- The row's outer View (track.tsx, styles.item) fixes its height at
  ITEM_ROW_HEIGHT with paddingVertical 3 and no margins; the card inside is
  flex:1, so the card is ITEM_ROW_HEIGHT - 6 tall.
- Tallest content, checked against the card: artwork thumb 46dp; the text
  block is title 15px font (about a 20px line) + artist marginTop 2 + artist
  13px font (about an 18px line) = about 40dp; the drag handle is a 20px
  icon + 8dp padding top and bottom = 36dp; the remove button is a 22px
  icon + 6dp padding = 34dp. Nothing exceeds the artwork, and the artwork
  (46) fits the card (64) with room to spare, so no content stretches the
  row: the fixed height governs.
- No separator: the list configures no ItemSeparatorComponent, and
  LegendList's scrollAxisGap is 0 (it derives from a columnWrapperStyle gap,
  which is not passed).
- The drax wrappers add nothing: SortableItem's Reanimated.View carries only
  its animated style (opacity/transform), and DraxView applies only the
  caller's style (none here) plus its drag style - no padding, margin, or
  height in either (read in the installed drax 1.1.0 source).
- ITEM_ROW_HEIGHT is 70 (src/configs/styling/dimensions.ts), so the real
  row height is exactly 70, and estimatedItemSize - already ITEM_ROW_HEIGHT -
  was numerically correct. The warning's text blames the estimate
  generically; in this app the estimate was never the problem.

The actual mechanism is the installed library's container pool ramp meeting
this list's full-draw configuration (all read in the installed 3.9.4
source):

- The list's drawDistance for queues up to 80 rows is the whole content
  (data.length x ITEM_ROW_HEIGHT, the visual fix pass's anti-recycling
  protection), so steady state needs one container per item: 50 for the
  reported queue.
- But the pool starts small. Until the list signals readyToRender, the
  effective draw distance is capped at INITIAL_DRAW_DISTANCE (50px), so the
  first render needs only the viewport's worth of containers (about 13).
  getInitialContainerPoolSize(50 items, 13 containers) = max(13,
  min(3 x 13, 13 + 64), min(50, 32)) = 39 - the logged numContainersPooled,
  exactly.
- The pool only expands AFTER a pass first exceeds it (then to
  getExpandedContainerPoolSize, 1.5x steps), and the draw window itself
  widens in steps (drawDistanceLimit grows from 50px by half the viewport
  every 16ms after a 100ms prewarm delay). Item sizes, meanwhile, were
  discovered through measurement passes: an unmeasured item's size came
  from the estimate/average, and a container's item could not be finally
  positioned until it had been measured.
- So in the post-(re)mount window - the queue list remounts on every sheet
  open (the settle key), and the mount effect immediately scrolls to the
  playing track - a scroll or fling that reaches a region whose containers
  do not exist yet triggers one pass that allocates 11-13 containers on
  demand (the logged numNeeded/stillNeeded), and those heavy rows (image,
  two gesture detectors, drax registration) paint a beat late: the blank.

The fix (src/components/Queue/index.tsx only; DraxList forwards the prop to
LegendList with its other list props):

- ADDED getFixedItemSize={() => ITEM_ROW_HEIGHT} - the installed library's
  own prop for fixed-size items ('In case items always have a fixed size,
  you can provide a function to return it', react-native.d.ts). In the
  3.9.4 source, a fixed size seeds sizesKnown for any index on demand
  (getKnownOrFixedSize), so every item's size and position is exact from
  the first pass with no estimate/average involved, the total size is
  exact, and a fixed-size container skips the measurement round entirely
  (canSkipMeasurement in the container-layout pass) - a region's containers
  are positioned in the same pass that allocates them, instead of a
  measure-then-position beat later.
- estimatedItemSize stays ITEM_ROW_HEIGHT, now documented in the component
  as the derived real height; with fixed sizes declared it no longer feeds
  the layout math.
- Nothing else about the configuration changed: drawDistance (full draw up
  to 80 rows), recycleItems, the alwaysRender drag pin, content padding,
  and the mount scroll-to-playing behavior are all as the visual fix pass
  left them.

Interaction with the visual fix pass's protections, as required: the
full-draw window is untouched, so no cell is reassigned during a drag on
queues up to 80 rows; the alwaysRender pin is untouched, so the dragged
song's cell stays mounted on longer queues. Fixed sizes strengthen both:
positions are computed from the declared size rather than measured sizes,
so a mid-drag re-layout cannot shift a row's slot by a measured-size
correction. The dragged row's recycling protection does not depend on the
pool (the pin keeps its container assigned), and is unchanged.

Honest limit: the pool's initial size and the draw-window ramp are the
library's internal design and no supported prop overrides them; the first
~250ms after a (re)mount can still allocate containers on demand if a
fling lands inside that window. What the fixed size removes is the
measurement lag that made those allocations paint late, and the
estimate-dependence the warning names. The device checks below are the
verdict, not this reasoning.

### Defect 2: the Reanimated opacity vs layout-animation warning flood

Evidence: logcat ReactNativeJS carried '[Reanimated] Property "opacity" of
AnimatedComponent(View) may be overwritten by a layout animation. Please
wrap your component with an animated view and apply the layout animation on
the wrapper.' dozens of times in bursts during queue activity and track
changes; it is also the LogBox warning behind the in-app toast.

The trigger, from the installed reanimated 4.7.1 source
(src/animationBuilder.tsx, checkStyleOverwriting): when a view carries a
layout-animation builder (entering/exiting/layout), Reanimated compares the
animation's properties against the view's style keys (for an animated
style, its initial value's keys) and warns once per mount for each common
property.

The inventory of every same-view combination in src/ and in the queue's
render path:

- THE firing instance: the queue row wrapper. src/components/Queue/index.tsx
  passes itemExiting={FadeOut.springify()} to DraxList; drax 1.1.0's
  SortableItem (the component that wraps every queue row) renders ONE
  Reanimated.View with style={itemStyle} - a useAnimatedStyle that writes
  opacity (0 for the dragged item, its placeholder hide) and transform -
  AND entering={itemEntering} exiting={itemExiting} on that same view.
  FadeOut's animation property is opacity; the animated style's keys
  include opacity; the check fires once per row mount. A 50-row queue
  mounting is a burst of dozens, and row remounts during queue activity
  repeat it. This is the flood, and it is also why the bursts track queue
  activity.
- Checked and cleared: components/ui/collapsible.tsx (entering FadeIn, no
  style prop at all); components/app-drawer.tsx (entering/exiting on the
  overlay and panel, but with static StyleSheet styles whose keys contain
  no opacity - the overlay's translucency is an rgba backgroundColor);
  components/animated-icon.tsx (entering keyframes with static styles, no
  opacity key in any style object); player-content.tsx, player-sheet.tsx,
  queue-content.tsx (useAnimatedStyle present, but no entering/exiting/
  layout prop anywhere in them, so the check never runs); the queue row
  component itself (plain RN views only).

The fix, exactly as the warning prescribes, applied where the two meet -
inside drax's SortableItem, maintained as a patch-package patch
(patches/react-native-drax+1.1.0.patch, alongside the existing track-player
patch; the project's postinstall already runs patch-package):

- SortableItem now renders an outer Reanimated.View carrying
  entering/exiting and NO animated style, wrapping an inner
  Reanimated.View carrying style={itemStyle}, wrapping the DraxView as
  before. Applied to src/SortableItem.tsx (the file Metro bundles: drax's
  package exports map the react-native condition to ./src/index.ts) and to
  lib/module/SortableItem.js (the default entry) so both resolution paths
  carry the same structure.
- Behavior preservation: the entering/exiting builders are the same props
  with the same values (our FadeOut.springify() unchanged); itemStyle is
  the same animated style object, producing the same opacity and transform
  values - transforms and opacity on the inner view render identically,
  since the wrapper adds no size, padding, or clipping of its own and both
  views shrink-wrap the same content. The row's measured height is
  unchanged (70, content-derived), so Defect 1's arithmetic is unaffected.
  DraxView registration/measurement happens inside the inner view exactly
  as before; page-coordinate measurements are indifferent to one extra
  unstyled wrapper.

Note the delivery consequence: this pass adds a file under patches/, which
the standing zip contents list does not currently include. The patch only
takes effect on his machine if patches/react-native-drax+1.1.0.patch is in
the delivery and patch-package runs (his npm install / postinstall does
it). Flagged for the delivery message.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS (this bundles drax from its
  src/ entry, so the patched SortableItem is exercised by the export).
- `npx eslint src/components/Queue/index.tsx`: completely clean, no errors
  of any kind. The other changed files are the drax patch sources under
  node_modules (not linted; not project code) and these notes.
- Awaiting his device verdict. Suggested checks: open the queue and scroll
  it fast up and down, repeatedly, watching for any blank of the row area;
  watch logcat (adb logcat -s ReactNativeJS:V) during queue opens, scrolls,
  and track changes for the LegendList container warning and the
  Reanimated opacity warning - both should be gone; drag the playing song
  the length of the queue and confirm the dragged row stays visible and
  the drop sticks (the visual fix pass's checks, still owed).

## Pass 2 of the full slate (2026-12-08, night) - the no-reset art strip, duration onto the record, and the notification audit

Item (2) of the full slate he approved at 19:52 ("I want all of this done to
be honest."). Pass 1 (queue list fix) was already in the tree and none of its
files were touched. Three items: the strip redesign (Defect A), the displayed
duration (Defect B), and a read-only audit of the system media notification
(Audit C).

### Defect A - the strip sits one track off: the no-reset redesign

Device evidence (his video 3, follow-up build): a settled frame 0:56 into
Rich Spirit showed the Mary J. Blige Stronger cover centered while title,
artist, album, and the pill (6 of 50) all read Rich Spirit; the cover belongs
to Tonight, the track playing six seconds later at 7 of 50 with every surface
agreeing. The follow-up pass had already moved the offset reset into a
useLayoutEffect keyed to the store's current INDEX; the defect survived it.

What the pre-pass code had, read end to end before changing anything:

- Three ArtPanels keyed by POSITION (offset -1/0/+1), each a permanent
  fixture receiving windowTracks[offset + 1] as a prop. The center fixture
  was the same element for every track the player ever showed; only the
  URI-keyed Image inside it (the art-flash fix) kept a swapped bitmap from
  painting.
- The strip transform is slideX - width in the memoized SlidingFrame; the
  gesture in player-sheet drives slideX (finger, then a 200ms completion
  timing to +/-stride), whose callback fires the raw skip; the engine event
  publishes the new index; a layout effect keyed to that index zeroed
  slideX.

The weaknesses the redesign removes: (1) the recenter was keyed to a NUMBER -
the index can repeat across a genuine track change (a rebuilt queue landing
on the same position; his queues are AutoMix playlists that regenerate), and
then the effect never refires and a displaced offset stands indefinitely
while every other surface, reading the record, is correct - exactly the
filmed settled state. (2) Position-keyed panels mean the strip's correctness
depended on content and offset arriving together; any commit in which the
window re-derived but the offset had not yet returned (or vice versa) paints
a neighbor under the viewport.

The construction now (all in player-content.tsx; player-sheet's gesture,
commit lock, and completion animation are untouched):

- windowEntries: the same [previous, current, next] window, but each entry
  carries its queue ENTRY ID (the store's queueEntryIds, minted per entry in
  the follow-up pass) as its React key. Panels render as
  ArtPanel keyed by entry ID. A panel element is created for one entry and
  only ever receives that entry's track as a prop; when the window rotates,
  surviving panels keep their elements (and their mounted, URI-keyed Images)
  and change slots, and the entering entry gets a fresh element. No element
  is ever re-purposed for a different song. Same-album neighbors keep their
  own panels; each panel's Image is keyed by the shared URI, so nothing
  remounts or flickers for a shared cover.
- The recenter is keyed to the current ENTRY ID (useCurrentEntryId, falling
  back to the engine track ID before the store's first publish). An entry ID
  changes on EVERY track change without exception: a different song, a
  different copy of the same song, a rebuilt queue at the same numeric index
  (entry IDs are re-minted at queue build). The layout effect cancels any
  in-flight slide animation (cancelAnimation) and then zeroes the offset, in
  the same commit that renders the new window, before that commit paints -
  so no surviving animation can rewrite the offset afterward, and the only
  remaining writers are a new gesture (blocked by the exactly-once lock
  until the change is absorbed) and commitArtSkip's safety zeroing, which
  also only moves the offset toward rest.

Why a neighbor's-cover frame can no longer exist: every painted frame is
one of two kinds. A gesture frame shows the window the gesture started on
with the offset at the finger or its completion animation - the panel under
the viewport is the current entry or the neighbor being deliberately slid
in, each painting its own cover from its own element. A settled frame has
offset exactly 0 with the current entry's own panel centered, because the
offset's return to rest is part of the same commit that publishes the new
window, never a separate later step, and the recenter's trigger (the entry
ID) cannot repeat across a change the way the index could. There is no
third kind of frame: no commit exists in which the window has rotated but
the offset has not returned, and no element exists that could paint one
entry's bitmap for another entry.

Interaction contract preserved, verified against player-sheet: art swipe is
still the raw skip (skipToNext/skipToPrevious, no restart rule) fired once
from the completion animation under artSlideLocked; the lock still clears on
the track-change publications; panels still carry art only; the stationary
text block and its melt-in are byte-untouched.

### Defect B - the displayed total reads the record

Device evidence (same videos): the player showed Rich Spirit with a 4:00
total and Tonight with a 3:22 total while the queue listing holds Rich
Spirit at 3:22 and Tonight at 4:00 - the totals were swapped across the
change. Cause, in one line: player-content computed
`duration = rawDuration > 0 ? rawDuration : (record ?? engine)` - the engine
progress clock won whenever it held any value, so the total rode the
engine's clock while the text, pill, and counter rode the record. The
publication pass had demoted the record to a fallback; this pass restores
his original spec (duration is part of the atomic record).

- Full player: the displayed total is now the live center track's own
  duration (the store record, the same object the text and pill read);
  the engine clock's duration is only the fallback when the record carries
  none, then the engine track's. The elapsed position stays on the guarded
  progress clock; handleSeek and the seekbar component are untouched (the
  seek clamp reads the same displayed total variable it always read).
- Mini player (audited, changed): it displays no total text, but its
  progress fill is scaled by a total - the engine clock's. It now scales by
  the published record's duration (its track already comes from the store),
  engine duration as the same fallback. Position stays on the clock.
- Queue subheader (audited, deliberately unchanged): it displays a queue
  END TIME, not a track total. Its totals already come from the records
  (the runtime sum reads t.duration per track); only the current track's
  remaining slice uses (engine duration - engine position) from a single
  guarded poll, a consistent pair from one clock, and the guarded hook
  already discards polls that span a change. Mixing the record's duration
  with the engine's position there could produce a negative remainder
  mid-change for no displayed benefit.

No queuing or publication logic changed: src/player/queuing/*,
src/stores/player/queue.ts, src/services/playback.ts, and
src/player/controls.ts are untouched; these are display-source changes in
the two surfaces.

### Audit C - the system media notification trails the app: no app-owned stale write

Observed twice on device: the Android media notification showed Gone about
12 seconds after the in-app player had moved to ATM, and showed Mr. Wrong
about 2 seconds after a tap started Gone.

Audit method and findings:

- An exhaustive search of src/ and index.ts finds ZERO calls to
  TrackPlayer.updateMetadataForTrack and ZERO calls to
  TrackPlayer.updateNowPlayingMetadata (grep count 0 for both). No app code
  writes notification metadata at all, on any clock.
- The only metadata the app ever hands the engine is each track object
  itself at queue-build time (services/playback.ts resolveTrack builds the
  Track with title/artist/album/artwork/duration from the Subsonic record) -
  written once, current by construction, never rewritten per change.
- The registered PlaybackService (services/playback-service.ts) only
  registers remote-event listeners (play/pause/stop/next/previous/seek/
  jump/duck) and the interruption state machine; it reads and writes no
  metadata.
- What remains is react-native-track-player's own Android service, which
  mirrors the ENGINE's active track into the MediaSession/notification on
  its own cadence. The lag he filmed is that mirroring (and the shade's
  rendering of it), not an app publication: the app's own surfaces, which
  read the store record, were already correct in both recordings while the
  card trailed.

Verdict: change nothing. There is no app-owned stale write to move onto the
record; the notification is a pure mirror of the engine's active track and
its update cadence is the platform/library's. If a future recording shows
the card disagreeing with the ENGINE (not just trailing the app), that would
be a library-level issue to raise with evidence, not an app fix.

### Verification

- `npx tsc --noEmit` PASS.
- `npx expo export --platform android` PASS.
- `npx eslint` on the two touched files (player-content.tsx,
  mini-player.tsx): 6 errors, all in player-content.tsx, all of the three
  pre-existing kinds - react-hooks/purity (useState(Date.now()) initializer,
  untouched line), react-hooks/immutability ("This value cannot be
  modified": the track-change listener's artSlideLocked write, untouched;
  and the recenter's artSlideX write, which is the same statement and kind
  the previous reset carried, relocated onto the entry-ID key), and
  react-hooks/set-state-in-effect (three, all in untouched pre-existing
  effects: the mount re-read and the two seek-hold effects). mini-player.tsx
  is clean. No new error kinds; no errors on any other changed line.
- Changed files: src/components/player-content.tsx,
  src/components/mini-player.tsx, plus IMPLEMENTATION_NOTES.md and
  CURRENT_STATE.md. No zip created (the parent packages the cumulative
  delivery).
- Awaiting his device verdict. Suggested checks: rapid back-and-forth
  swipes between two tracks on different albums, watching the cover at
  settle and mid-track (the filmed failure was settled, ~1 minute in);
  skip and confirm the total duration matches the queue listing for the
  same song; pull the notification shade right after a skip and note what
  the media card shows (expected: it may still trail briefly - that is the
  engine mirror's cadence, per Audit C; what matters is that it converges
  to the playing song).

## Pass 3 of the full slate (2026-12-08, night) - the full navigation pass: per-screen backdrops, slide restored, skeletons, build stamp

Item (3) of the full slate, and the permanent form of the Claude
animation experiment. The experiment (animation 'none' + themed
contentStyle + themed navigation theme, one file) killed the
screen merge in device frames; this pass builds the reviewed
final shape around that result: every screen paints the theme's
full background itself, the slide animation comes back on top of
that opacity, loading states become skeletons, and the build
carries a stamp so a recording can be matched to a build.

### The backdrop construction

`src/components/screen-background.tsx` now renders the theme
treatment through one shared core (`BackdropTreatment` +
`backdropStyle`) in two placements:

- `ScreenBackground` (unchanged role): the root wrapper in
  `_layout.tsx`, behind the stack, the sheets, and the drawer —
  the outermost guarantee that something opaque is always
  painted.
- `ScreenBackdrop` (new): the SAME treatment (Midnight's theme
  background image over its matte color; Aurora's and Daylight's
  gradients via `experimental_backgroundImage`) painted as an
  absolute-fill layer INSIDE a screen, with the screen's content
  in a flex:1 wrapper above it.

The Stack in `src/app/_layout.tsx` passes `screenLayout` (the
vendored native-stack navigator in expo-router 58 supports it;
verified in `createNativeStackNavigator`'s props and core types,
not assumed) wrapping every screen's element in
`ScreenLayoutBackdrop`, a real component so the backdrop's
`useTheme` is an ordinary render. Because the layout wraps the
screen element INSIDE the native screen, the backdrop is part of
the screen's own view hierarchy: it slides in with the screen
and covers the previous screen completely from the transition's
first frame, in loading, error, and data states alike.

Screens keep their `backgroundColor: 'transparent'` roots on
purpose: the design's background IS the treatment (the Midnight
image, the Aurora/Daylight gradients), and solid-painting each
container in the flat `background` token would cover the
gradient the same design calls for. Opacity is provided by the
screen's own backdrop layer beneath the transparent root, not by
the root's paint. The experiment's themed `contentStyle` and the
navigation theme's `colors.background` are retained untouched as
the outer guarantee behind the stack.

### The animation decision: slide_from_right, restored

The experiment ran `animation: 'none'` because the merge
mechanism was (a) transparency and (b) the DEFAULT animation's
alpha fade. With (a) closed by construction, (b) is the only
question, and the installed library answers it. react-native-
screens is 4.30.1 (package.json). In its Android source,
`utils/FragmentTransactionKt.kt` maps `StackAnimation.
SLIDE_FROM_RIGHT` to `R.anim.rns_slide_in_from_right` /
`rns_slide_out_to_left` on open and the mirrored pair on close.
Those resources (`res/base/anim/`) are pure `<translate>`
animations (100% -> 0% and 0% -> -100%, medium duration) with
NO `<alpha>` element. The alpha lives in the DEFAULT enter
animation the Stack ran before the experiment:
`rns_default_enter_in.xml` is a `<set>` carrying
`<alpha fromAlpha=0 toAlpha=1>` plus a scale — the whole incoming
screen, background included, fading in over the old one, which
is why no amount of screen painting could have fixed the merge
while the default ran. `slide_from_right` carries no such
component, so the slide is restored: `animation:
'slide_from_right'` in the Stack's screenOptions, with the
reasoning recorded in a comment at the setting.

### The per-screen audit

Every route in `src/app/` was read. "Root" below means the
screen's flex:1 container (all screens share the
`{ flex: 1, backgroundColor: 'transparent', paddingTop: 36 }`
shape unless noted), now backed by its own ScreenBackdrop in
every state. Loading states that were spinner-only now render
skeletons via the shared `LoadingState` (library-ui), which was
rebuilt to render skeleton blocks instead of a spinner, or via
the detail skeleton directly.

| Screen | Loading state before | After this pass |
| --- | --- | --- |
| Home (`index`) | Session restore: bare centered spinner root. Sections: one batch load behind a single centered spinner; sections appeared all at once. | Restore: header + `SkeletonSections` inside the container. Sections now STREAM per key (`loadSection` per key, pending set + loaded map, run-id guarded): each section renders its own `SectionSkeleton` (kind-shaped: card row / circles / track rows) until its data lands, then swaps in place. Empty sections render nothing, as before; the all-empty hint waits until nothing is pending. |
| Albums (`albums`) | `LoadingState` spinner + label. | `LoadingState variant="grid"` — two-column square grid skeleton. Root and states unchanged otherwise. |
| Artists (`artists`) | `LoadingState` spinner + label. | `LoadingState` rows skeleton (circle avatars, matching the list). |
| Artist detail (`artist/[id]`) | Three different bare roots: hint center, error center, spinner center; header absent until data. | One container + header across all states; loading body is `SkeletonDetail round` (200dp round cover block + lines + rows); error and signed-out bodies sit inside the same root. |
| Album detail (`album/[id]`) | Same three-root shape as artist detail. | One container + header; loading body is `SkeletonDetail` (220dp cover block + lines + action pills + rows); error/signed-out inside the same root. Playback/download logic untouched. |
| Section pages (`section/[key]`) | `LoadingState` spinner. | `LoadingState` with the variant chosen by the section's kind (albums: grid, artists: rows, tracks: song rows). `SECTION_KINDS` is now exported from the sections service for this. |
| Playlists (`playlists`) | `LoadingState` spinner + label. | `LoadingState` rows skeleton. |
| Playlist detail (`playlist/[id]`) | Bare `EmptyState` root (signed out), bare `ErrorState` root (error), spinner center root (loading). | One container + header across all states; loading body is `SkeletonDetail` (200dp); signed-out and error bodies inside the same root. |
| Radio (`radio`) | `LoadingState` spinner + label. | `LoadingState` rows skeleton. Playback path untouched (fenced). |
| Search (`search`) | Bare centered spinner while a query is in flight. | `SkeletonRows` (48dp square avatars, matching the grouped result rows). The empty-query and no-matches states were already instant/local content states, unchanged. |
| Downloads (`downloads`) | No loading state; the list renders from the local registry store, with free-space resolving behind it. | Unchanged, deliberately: the data is local (AsyncStorage registry, loaded at session sync before the user can navigate here), so there is no user-visible async wait to skeleton over. Noted here per the audit rule. |
| Recently Played (`recently-played`) | No loading state; renders local history on focus, empty state until the read lands. | Unchanged, deliberately: the source is the app's own AsyncStorage history — a local read, effectively instant; no network wait exists to cover. |
| Recently Added (`recently-added`) | `LoadingState` spinner. | `LoadingState variant="grid"`. |
| Settings (`settings`) | No loading state (renders immediately, prefs resolve into it). | Unchanged as a loading matter; gains the Build stamp row (below). |
| Profile (`profile`) | No loading state; renders immediately, display name resolves into the field. | Unchanged: local prefs only, no async content wait. |
| Connect form (`index` signed-out state, `components/connect-form.tsx`) | No loading state; the form is the content. | Unchanged: nothing loads. Its transparent root now sits on Home's per-screen backdrop like every other state. |
| Player / Queue / notification.click stubs | Already paint `backgroundColor: theme.background` on a flex:1 root; they replace themselves with `/` immediately. | Unchanged: already opaque roots, no content, no wait. They also receive the screenLayout backdrop like every screen, harmlessly. |

### Skeletons

New file `src/components/screen-skeleton.tsx`: `SkeletonGrid`
(two-column square cards + lines), `SkeletonRows` (circle /
square / no avatar, two lines + trailing block), `SkeletonDetail`
(centered cover block, title/meta lines, action pills, song
rows), `SectionSkeleton` (one Home section by kind) and
`SkeletonSections` (a stack for the restore state). All blocks
are static Views in theme tokens (`backgroundElement` fills,
`cardBorder` outlines) — NO animation of any kind: no fade-in,
no shimmer, no animated opacity, per the brief and the queue
list fix's lesson. They render inside the screen's opaque root
on the first frame while data is pending, replacing every
spinner-only state found above. `LoadingState` in library-ui
keeps its call-site shape (the old `label` prop is still
accepted, no longer rendered) and dispatches to the skeleton
variants.

### The drawer

Audited, and the panel is already opaque in all three themes —
no code change was needed, and inventing one would have been
dishonest. The panel paints `backgroundColor:
t.backgroundRaised`, which is an opaque hex in every palette:
Midnight `#14110D`, Aurora `#0B2A3C` (its `backgroundRaised` is
the gradient's top stop as a SOLID color, not the translucent
`glass` token), Daylight `#FFFDF7`. The glass language survives
only INSIDE the panel, over that opaque backing (the active
row's `amberWash`, glass-toned borders), which is the recorded
design line: translucency is decoration inside a surface, never
a window into what is beneath it. The see-through drawer in the
18:28 video belonged to the pre-backdrop builds; with the panel
backing verified opaque and the screens behind it now painting
their own backdrops, there is no remaining path for content to
ghost through the panel.

### Build stamp

New file `src/constants/build-stamp.ts` exports `BUILD_STAMP`,
set for this delivery to `2026-12-08 full slate`. Settings
gains a Build row at the top of its About section showing the
stamp alongside the app version, with copy stating why it
exists. STANDING RULE, recorded here as the brief requires:
every future pass bumps `BUILD_STAMP` before delivery, so any
screen recording, screenshot, or log can be matched to exactly
one build. (Today's build-identification confusion — a video
judged against the wrong build more than once — is the reason
this exists.)

### Fences kept

No playback, publication, queuing, queue-list, drax, art-strip,
seekbar, interruption, or playback-intent code was touched;
`player-content.tsx`, `mini-player.tsx`, the Queue files, and
the queuing files are untouched. Theme token VALUES are
unchanged (no skeleton-specific tokens were needed — the
existing `backgroundElement` / `cardBorder` surface tokens
serve). No new dependencies; `package.json` unchanged. Files
changed: `src/app/_layout.tsx`,
`src/components/screen-background.tsx`,
`src/components/screen-skeleton.tsx` (new),
`src/constants/build-stamp.ts` (new),
`src/components/library-ui.tsx`, `src/app/index.tsx`,
`src/services/home-sections.ts` (SECTION_KINDS export only),
`src/app/albums.tsx`, `src/app/recently-added.tsx`,
`src/app/section/[key].tsx`, `src/app/album/[id].tsx`,
`src/app/playlist/[id].tsx`, `src/app/artist/[id].tsx`,
`src/app/search.tsx`, `src/app/settings.tsx`,
`IMPLEMENTATION_NOTES.md`, `CURRENT_STATE.md`.

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS.
- eslint on all 15 touched code files: 5 errors, ALL the one
  pre-existing kind `react-hooks/set-state-in-effect`. Four sit
  on untouched lines (albums.tsx:173, recently-added.tsx:100,
  search.tsx:58, section/[key].tsx:54 — the screens' long-standing
  load effects). The fifth, index.tsx:107, is Home's load effect,
  rewritten in place for the per-section streaming with the
  identical `useEffect(() => { void load(); }, [load])` call
  pattern it had before the pass — same kind, same statement,
  relocated. The new files (screen-skeleton, build-stamp),
  screen-background, _layout, library-ui, the three detail
  screens, settings, and home-sections are completely clean.

### Device checks (his to run)

Navigate Home into a section list, into a detail, and back, in
all three themes, watching for any bleed or doubled content
during the slide; cold-open the slow screens (Albums, Artists,
a section page, an album) and confirm skeletons in the theme —
never the previous screen, never a bare spinner; confirm the
Settings About Build row reads `2026-12-08 full slate`; pull
Home to refresh and watch sections swap in one by one over
their skeleton blocks.

## Drag and art fix pass (2026-12-08, evening), build stamp `2026-12-08 drag and art fix`

Built on the full-slate tree. Both defects from his 20:42 checklist
verdicts (Check 3 queue: ISSUES PERSIST; Check 4 player: ISSUES
PERSIST). Nine spec inputs arrived during the pass; the rulings are
recorded first because they redefined both defects while the work
ran.

### His rulings during the pass (verbatim where quoted)

- 20:45, on the art: "That's expected with this application, it's
  actually a design choice, It is supposed to persist until the user
  finishes making their choice, that's after a second, then it
  transitions to the metadata of the song now playing." The persist
  while choosing is intended; most video-1 frames were withdrawn as
  defect evidence.
- 20:46, refining it: "But that's the text, the text isnt the issue,
  the issue is the background transitioning, and the album art
  transitioning." The persist-then-transition describes the TEXT,
  which is behaving as designed and is fully fenced: text timing,
  rendering, and the melt were not touched in this pass. Defect A is
  only (1) the background tint transition and (2) the album art
  transition at a track change.
- 20:53, the art reference (his recording, frame-verified): a button
  skip slides the two covers side by side on one horizontal strip,
  full size, rounded corners, a gutter of background between the
  panels, no crossfade between covers, no scaling, one continuous
  slide. Mid-slide the backdrop still holds the previous tint; about
  0.7s later the new cover is centered and only then has the
  backdrop crossfaded once to the new tint. Standing spec: the slide
  is the transition for EVERY track change (button, swipe, queue
  tap, natural advance); the backdrop crossfades exactly once after
  the new cover centers, never before, never reverting.
- 20:55, the queue reference (his recording, frame-verified,
  205-song queue): handle touch lifts the row within about a
  second; the dragged row is a solid, fully opaque copy floating
  over the list tracking the finger for the whole drag; the other
  rows reflow live, opening the target slot; every drop lands where
  shown and sticks; pickup is prompt every time; the playing row
  stays pinned at top with its progress line; the header counter is
  steady. Standing spec for Defect B. (One single-frame doubling
  during one drop exists in the reference itself; not a
  requirement.)
- 20:57, METHOD DIRECTIVE, now a standing project rule: "Other
  people already figured this out, which is why I was asking about
  open source GitHub repos. The idea was to use their code, and add
  it to our application. Line for line, as long as the dependencies
  didn't differ." For solved problems, adopt open-source code line
  for line when the dependencies match, translating only the seams
  (data model, theme tokens), keeping attribution; hand-roll only
  when no upstream implementation matches, and say so plainly.
- 21:09, Tempus refinements: in both references and in Tempus the
  drag handle sits at the RIGHT edge of each row (Scraftie's copied
  queue had it at the left): match it, still a generous target.
  Tempus scroll standard: during fast scroll row TEXT never blanks,
  only cover thumbnails pop in late. Tempus art under rapid
  swiping: the slide is continuous and finger-following and settled
  frames agree; Tempus is not perfectly atomic mid-slide (its text
  swaps ahead of the art, one artist line doubled): do not copy
  those imperfections, his spec governs.
- 21:12, superseding handle-only dragging, verbatim: "I honestly
  prefer it on the right, but that's just for decoration on tempus,
  you can press and hold anywhere on the track and it allows you to
  rearrange." And: "Something that I've been trying to implement."
  Ruling: drag pickup is LONG-PRESS ANYWHERE ON THE ROW; the whole
  row is the drag surface; the handle glyph at the right edge is
  decoration only, not the touch target. Contract preserved: plain
  tap still plays from the row, scrolling still scrolls (the
  long-press threshold separates pickup from scroll and tap), the
  row's remove control does not start a drag.
- 21:15, decision, verbatim: "Keep Scraftie, Tempus as the
  blueprint." The fork-Tempus route was presented and declined.
  Scraftie stays React Native with his design; Tempus
  (github.com/eddyizm/tempus, GPL-3.0, native Android, fork of
  Tempo) is the behavioral blueprint for the queue sheet and the
  art slide. Tempus source is consulted for how the interactions
  work; its Java/Kotlin is never copied into the app. Jellify
  remains the line-for-line React Native donor.
- 21:16, refinement, verbatim: "I never wanted to fork from tempus
  anyway. I just wanted tempus code for the queue and the now
  playing screen, as well as the fluid transitions. I don't
  necessarily like their transitions or at least the size of their
  album art but it is fluid." Tempus supplies the mechanics and the
  FLUIDITY (continuous, finger-following, no stalls, no blanking,
  settled frames in agreement). Tempus's look is not imported: not
  its transition styling, and specifically not its album art size.
  Scraftie's design governs all appearance.

### Defect A: art slide and backdrop (player-content.tsx, player-sheet.tsx)

Offset writers audited (every writer of artSlideX and of the strip
transform): the swipe gesture's onUpdate/onEnd in player-sheet, the
pass-2 recenter layout effect in player-content, the absorb paths,
and commitArtSkip's safety timeout in player-sheet. Convicted
mechanisms:

1. No programmatic slide existed. The strip rendered the LIVE
   window and the recenter effect zeroed the offset the moment the
   center entry changed, so any change with no gesture (button
   skip, queue tap, natural advance) CUT cover to cover; combined
   with the gesture path's own settle, a settled state could hold
   the strip one panel off whenever a gesture settle and the
   recenter disagreed about which commit they belonged to.
2. Backdrop double transition, part one: the crossfade effect set
   fadeProgress back to 0 on every retarget, snapping the overlay
   off and exposing the OLD committed tint at full strength before
   fading again. That is the filmed revert (new tint, old tint for
   about 0.6s, new tint again).
3. Backdrop double transition, part two: for uncached artwork the
   tint target resolved to the theme base while the color sample
   was in flight, then to the sampled color when it landed: two
   transitions per cold change. The tint target also read the LIVE
   record, so the backdrop could lead or disagree with the art
   panel, which renders the display window (below).
4. commitArtSkip reliability hole: its 900ms safety timeout zeroed
   the offset and cleared the lock if still locked, but could not
   tell its own skip from a later one; a second skip committed
   within 900ms whose playback event landed slowly had its slide
   animation cancelled by the first skip's timeout (completion
   callback finished=false, so that skip never fired). The art
   gesture itself was also rebuilt on every PlayerSheet render
   (Gesture.Race re-created), a further source of gesture identity
   churn.

Construction shipped:

- DISPLAY window: the strip now renders a display window state
  (displayEntries) that changes only through the slide driver,
  never directly from the live window. The driver (absorbOrSlide)
  runs in a layout effect on every center change: same center,
  settle the display on the live window; a gesture offset in
  flight, absorb it (cancel, zero, commit the live window); the
  new center is a displayed neighbor, run ONE withTiming slide of
  the strip to that panel, and only on its completion commit the
  live window and recenter the offset to zero in the following
  layout effect (pre-paint, so no displaced frame can paint); any
  other change (queue jump, rebuild), cut straight to the live
  window. Rapid successive skips chain: a slide that completes into
  a center that has already moved again re-runs the driver from
  the recenter effect. Settled offset is therefore correct by
  construction: the offset is nonzero only while a gesture or a
  timed slide owns it, and both end by committing the window they
  slid to.
- Backdrop: the tint target is resolved from the DISPLAY center
  (the cover actually centered), not the live record, so the
  backdrop can never lead the art. An uncached, not-yet-failed
  artwork URI resolves to HOLD (null): the effect returns early
  and the resting tint stays; when the sample lands, tintByUri
  state changes and the effect retargets once. A failed URI
  resolves to the theme base. The retarget branch no longer resets
  fadeProgress: the new timing continues from the live progress
  value, so a retarget mid-fade bends the fade to the new target
  instead of snapping the overlay off. Net behavior per his spec:
  the backdrop holds the previous tint during the slide and
  crossfades exactly once, after the new cover centers, never
  reverting.
- player-sheet: commitArtSkip's timeout is generation-guarded (a
  timeout acts only if its generation is still the latest and the
  lock is still held), and the raced art gesture is memoized so
  its identity is stable across renders.
- Text: untouched, per the fence. The melt, its timing, and its
  inputs are byte-identical to the slate build.

Upstream attribution, Defect A: hand-built, with the reason stated
plainly per the method rule. Jellify's player art is pager-based
(react-native-pager-view appears in Jellify's live package.json);
pager-view is NOT in Scraftie's package.json, so the dependencies
differ and there is no line-for-line donor for the slide on this
stack. The shipped construction extends Scraftie's own existing
gesture slide (same panels, same shared offset) to programmatic
changes, which is also what keeps the exactly-once commit lock and
the raw-skip gesture untouched. Tempus blueprint (read, never
copied): Tempus's player is PlayerBottomSheetFragment hosting
ViewPager2 pagers (a vertical pager switching Controller and Queue,
a horizontal pager in PlayerControllerFragment), one pager offset
driven continuously by the finger and by programmatic page changes
alike, with exactly one settled page. The mapping: Scraftie's
strip has the same single-offset property, one shared value moved
by the gesture and by withTiming to the same destination, so both
paths produce the same continuous slide; the fluidity is the
quality matched, not Tempus's styling or art size.

### Defect B: queue drag visuals, pickup, mount blank (Queue, drax config)

Dragged-view rendering path, traced in the installed
react-native-drax 1.1.0 source: the dragged item is NOT the
original row. DraxProvider renders a HoverLayer as the last child
of its root view (absoluteFill); when a drag starts, the provider
stores hover content and bumps a version counter, HoverLayer
paints that content at opacity 1 translated to the hover position
shared value, and its layout effect flips the drag phase to
dragging and marks hover ready, which is what hides the original
row (SortableItem sets its opacity to 0 while it is the dragged
id). The default hover content is built in handleDragStart
(hooks/useCallbackDispatch) from the dragged view's REGISTERED
props children.

Convicted cause of the invisible dragged row: DraxView registers
its props in the provider registry only on mount, and refreshes
them only when capability props change (draggable, receptive,
monitoring, collisionAlgorithm). Under LegendList recycling, the
registered children element for a recycled container is therefore
stale by construction, and in Scraftie's tree the default hover
built from it never painted at all, while every other drag signal
(phase activation, origin gap, position math, auto-scroll, drops)
verified working, which is why the drag functioned with no visible
row. Drax's supported alternative is the per-item
renderHoverContent branch of the same handleDragStart: at drag
start it builds a fresh element from the dragged item's own render
callback with its measured dimensions. That branch is reachable
only through Drax's composable API (useSortableList,
SortableContainer, SortableItem, all exported from the package
index), because DraxList's shared itemDraxViewProps cannot carry
per-item closures.

Construction shipped:

- Queue/index.tsx now composes the list from useSortableList,
  SortableContainer, and SortableItem, replicating DraxList's own
  wiring (same hook options DraxList passes, same LegendList props
  it forwards: onScroll, onContentSizeChange, stableKeyExtractor).
  Each SortableItem receives renderHoverContent, which renders a
  fresh QueuedTrack for the dragged item inside a view sized to
  the item's measured dimensions: the floating row is the row
  itself, fully opaque (hoverStyle keeps opacity 1), built at drag
  start from the item actually dragged, immune to registry
  staleness.
- Whole-row pickup (his 21:12 ruling): itemDraxViewProps no longer
  sets dragHandle, so DraxView attaches its pan gesture to the
  whole row view instead of routing it to a handle. The pickup
  delay is one shared constant, QUEUE_DRAG_LONG_PRESS_MS = 120,
  passed as the list's longPressDelay (Drax's supported
  configuration: it flows to RNGH's activateAfterLongPress) and
  also capping both row taps via their tap gesture's maxDuration,
  so a press held to the pickup threshold has already failed as a
  tap and can never also play or remove the track; a tap on the
  remove control resolves or fails before the threshold, so it
  never starts a drag. Scrolling still scrolls: below the
  threshold the pan is a scroll, at the threshold it is a pickup.
- Handle placement (his 21:09 and 21:12 rulings): the DraxHandle
  block moved to the RIGHT edge of the row, after the remove
  control. With no handle gesture configured, DraxHandle renders a
  plain view (its own source comment anticipates exactly this
  hover-clone case): the glyph is decoration only. The strip keeps
  its full-row-height, roughly 40dp-wide geometry, which began as
  the enlarged touch target for the grasp report and stays as the
  visual affordance.
- Mount blank: mechanism found in the installed @legendapp/list
  3.9.4 bundle: when drawDistance exceeds the initial draw cap
  (50px), the first render's effective draw is capped until the
  prewarm widens the draw-distance limit in steps after mount; the
  pool is sized from the (initially capped) scroll length, so a
  mount-time scroll to the playing row lands mid-ramp and forces
  on-demand containers inside the visible window: the filmed first
  second of unrendered and doubled rows. Levers shipped:
  estimatedListSize (the page's real dimensions) seeds the first
  render's scroll length so the pool is sized for the full-draw
  window at first paint; the mount scroll to the playing row now
  runs from the list's onReady callback (fired after layout and
  initial scrolling complete) with a 1200ms mount-effect fallback
  if onReady never fires; and itemExiting (the FadeOut layout
  animation on rows) is removed entirely, the named suspect for
  the doubled and ghosted text during reassignment churn (the
  pass-1 Drax patch stays as belt and suspenders). Outcome
  statement: the construction makes FIRST PAINT complete (pool
  sized correctly from the first render, mount scroll gated on
  readiness); the on-demand container warning may still fire if a
  fast scroll outruns the pool mid-list, but the mount blank and
  the doubling have their mechanisms removed, not merely
  outrun.
- Reorder and publication behavior: untouched. onReorder,
  onDragEnd handling, the write lock, synchronous local adoption,
  read-back verification, the live counter, and the pinned playing
  row are the same code paths as the slate build; this pass
  changed rendering and input only.

Upstream attribution, Defect B: the queue wiring remains the
Jellify copy (Queue/index.tsx, components/track.tsx,
configs/styling/drax.ts; Jellify's live package.json pins
react-native-drax 1.1.0, an exact match, with @legendapp/list
3.9.2, gesture-handler 3.5.0, reanimated 4.8.0, RN 0.88.1). The
line-for-line diff against the local Jellify reference found the
wiring near-identical; the differences that matter are recorded in
the Queue header comment (upstream's explicit height and opaque
background, its initialScrollIndex props which Scraftie removed on
device evidence and does not restore, draw distance, and the
handle geometry). The fix itself comes from Drax's own supported
surface (the composable API and renderHoverContent in the
installed package), adopted because the DraxList-level wiring
Jellify uses cannot carry the per-item hover renderer. The Drax
patch (patches/react-native-drax+1.1.0.patch) is UNCHANGED; the
audit proved no patch extension necessary. Tempus blueprint
(read, never copied): PlayerQueueFragment hosts the queue
RecyclerView (rows from PlayerSongQueueAdapter over
item_player_queue_song.xml, the handle image queue_song_holder_image
a visual indicator in the layout) with an ItemTouchHelper attached
for drag-to-reorder and swipe-to-remove; ItemTouchHelper's
contract is the blueprint: long-press pickup anywhere on the item,
the dragged view drawn over the list following the finger, onMove
driving adapter moves so rows reflow live around it; reorder
commits through MediaManager.swap() onto the Media3 timeline
(moveMediaItem) with persistence via the queue repository. The
mapping: long-press-anywhere maps to the whole-row Drax gesture
with the 120ms threshold; the drawn-over dragged view maps to the
HoverLayer carrying the renderHoverContent row; the live reflow
maps to Drax's displacement over the LegendList; MediaManager.swap
maps to Scraftie's existing publication path, which this pass did
not touch.

### Changed files

- src/constants/build-stamp.ts (stamp bumped to
  `2026-12-08 drag and art fix`)
- src/components/player-content.tsx (display window and slide
  driver, backdrop hold and no-reset retarget, failed-sample
  state)
- src/components/player-sheet.tsx (generation-guarded commit
  timeout, memoized art gesture)
- src/components/Queue/index.tsx (composable Drax API,
  renderHoverContent, estimatedListSize, onReady-gated mount
  scroll, itemExiting removed)
- src/components/Queue/components/track.tsx (handle to the right
  edge as decoration, tap maxDuration caps)
- src/configs/styling/drax.ts (QUEUE_DRAG_LONG_PRESS_MS, dragHandle
  removed, header records the deviations)
- IMPLEMENTATION_NOTES.md and CURRENT_STATE.md (this section and
  the state update)

No new dependencies, no package.json changes, no patch changes.
Fences held: seekbar and seek machinery, publication and queuing
logic, navigation, the interruption handler and playback-intent,
and all text behavior are untouched.

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS.
- eslint on the six touched code files: 13 errors, all in the
  three pre-existing kinds. Baseline (measured on the pre-pass
  files from the full-slate zip): 10 errors, player-content 6
  (purity 1, immutability 2, set-state-in-effect 3), player-sheet
  4 (all immutability). After the pass: player-sheet is exactly
  its baseline 4 (all immutability, untouched lines);
  player-content is 9 (purity 1 and set-state-in-effect 3
  unchanged in kind and count; immutability 5, of which the new
  instances sit on the new slide-driver lines 699, 712, 766, 770:
  shared-value writes inside the driver callback and the recenter
  layout effect, the same write pattern the baseline instances
  use). Queue/index.tsx, Queue/components/track.tsx,
  configs/styling/drax.ts, and build-stamp.ts are clean.

### Device checks (his to run)

- Art: skip with the button, swipe, tap a queue row, and let a
  track end naturally; on every path the covers should slide side
  by side, the backdrop should hold the old tint during the slide
  and crossfade once after the new cover centers, never reverting;
  settled frames should always show the playing song's cover.
- Queue: open the queue and watch the first paint (rows complete
  immediately, no blank or doubled text); press and hold ANYWHERE
  on a row: it should lift promptly as a solid visible copy and
  follow the finger, rows opening the target slot as it travels,
  the drop landing where shown and sticking; a plain tap still
  plays, a scroll still scrolls, the remove control still removes
  without starting a drag; the handle glyph sits at the right edge
  as decoration.

## Own-drag pass (2026-12-08, night), build stamp `2026-12-08 own drag build`

### Why this pass

Device verdict on the drag-and-art build (2026-12-08 21:42): the
player half is fixed on device (Defect A closed), and the queue
drag failed the same way for the third construction in a row -
the long-pressed row vanished from its slot and came back on
release, the floating row never painting, while pickup, the gap,
the live counter, and the drop machinery all worked. DeGarrius
ordered this build in words: "That is the next build. Build it."
The accepted diagnosis: the dragged row's paint layer was rented
from react-native-drax, and the rented layer is what fails;
Tempus's drag works because Android's ItemTouchHelper draws the
dragged item itself, in the same hierarchy, following the
finger. This pass owns the floating row end to end, following
the ItemTouchHelper mechanics (the Tempus blueprint).

### The construction decision: own the whole drag, Drax removed

The brief allowed keeping Drax for displacement only if its
displacement demonstrably does not depend on its hover
rendering. It does depend, on the installed drax 1.1.0 source:
every DraxView registers a MEASURED position with the provider,
and slot detection, the shift targets, the snapback, and the
hover's content all read that one measurement registry. That
registry is the machinery behind every drax-era failure on
device: the ~3-row float and the drop revert (measurements taken
against an unsynced scroll value), the mid-drag blanks and
doubled rows (re-measure races against auto-scroll), and the
hover that never painted across three constructions (registry
children stale under LegendList recycling). Displacement
therefore cannot be certified independent of the layer that
kept failing - and it does not need to be kept at all: with the
fixed ITEM_ROW_HEIGHT (70dp, exact - see the queue list fix
pass), every position the drag needs is arithmetic, not
measurement.

What Drax still does: nothing. `react-native-drax` is removed
from package.json; `src/configs/styling/drax.ts` and
`patches/react-native-drax+1.1.0.patch` are deleted (the patch's
SortableItem wrapper split is moot without the library; the
track-player patch remains). QUEUE_DRAG_LONG_PRESS_MS (120)
moved into `src/configs/styling/dimensions.ts`, beside
ITEM_ROW_HEIGHT, still consumed by both the pickup gesture and
the row taps' maxDuration so the two thresholds cannot drift
apart. `react-native-draggable-flatlist` remains in package.json
untouched: it is a dependency but is used nowhere in src, and
only the Drax removal was sanctioned. Install step changes for
this pass: `npm install` IS required (package.json changed; the
install prunes drax and re-runs patch-package). Because
extract-over does not delete files, `src\configs\styling\drax.ts`
and `patches\react-native-drax+1.1.0.patch` must be deleted on
his side by hand - an orphaned drax patch can make patch-package
error at postinstall once drax itself is uninstalled.

### How the floating row is rendered and positioned

The floating row is a plain absolutely positioned Reanimated
view in the Queue component's own tree
(`src/components/Queue/index.tsx`): rendered as a sibling AFTER
the LegendList inside the queue sheet's root view,
`pointerEvents='none'`, pinned to the viewport top with height
ITEM_ROW_HEIGHT and zIndex/elevation 20, so it paints above the
list. Its content is a `passive` QueuedTrack - the same row
component with no gestures and no animated root - for the queue
store's record at the dragged index, captured when the pickup
lands. Its transform is `translateY = dragTop`, a reanimated
shared value written by our own gesture-handler pan: at pickup,
`dragTop = index * 70 - scrollY` (the slot's viewport top);
during the drag, `dragTop = pickupTop + translationY`, so the
row follows the finger 1:1 with no grab-offset bookkeeping (the
offset cancels out of the slot math below). No Drax hover layer
and no library rendering of the dragged item in any form. No
scale is applied (ItemTouchHelper does not scale; the old 1.05
was Jellify/Drax styling).

The gesture lives on the row (`components/track.tsx`): a
`Gesture.Pan()` with `activateAfterLongPress(120)`, one instance
on the row body and one on the right-edge grip strip - press
and hold ANYWHERE on the row picks it up (his Tempus ruling,
2026-12-08 21:12), except the remove control, which is covered
by no pan and can never start a drag. The grip glyph stays at
the right edge as decoration. The pan is the ancestor detector
and the existing v3 tap gestures nest inside it on the body;
the taps are unchanged, including their maxDuration cap at the
same 120ms - a tap fails itself at the pickup threshold, so a
press is a tap OR a pickup, never both, the same contract the
taps held against the old library pan. All pan callbacks are
worklets that do only shared-value writes, inline arithmetic,
and runOnJS crossings to the Queue's JS lifecycle - no plain JS
helper is called from a worklet (the standing rule from the
seekbar crash root cause).

### Slot crossing, displacement, and auto-scroll

The list's DATA does not move during a drag. Displacement is
visual only, Drax's model reimplemented with computed positions:
each draggable row's animated style reads the `dragFrom` and
`dragTarget` shared values; the dragged entry's own cell renders
at opacity 0 - an empty placeholder of the same 70dp height
holding its space, its footprint painted with the sheet color
so the slot reads empty and nothing beneath shows through -
and rows strictly between the origin and the target shift by
one row height toward the origin (`withTiming`, 180ms),
opening the target slot live. Because the data never mutates
mid-drag, no cell is reassigned and the dragged cell's gesture
detector is never remounted under the finger.

Slot detection is center-based, ItemTouchHelper's rule: the
target is the slot holding the dragged row's center,
`clamp(floor((dragTop + scrollY + 35) / 70), 0, length - 1)`,
recomputed on every pan update; on a change, the shared value
updates and the Queue reports the pending target to
queue-content through the same drag event contract as before
(start reports the origin index and item, position changes
report the pending target against the pre-drag order, end fires
at the drop), so the header's live counter follows the playing
entry by ID exactly as it did.

Edge auto-scroll: the pan writes an `edgePush` shared value
(-1 when the floating row's top is within 64dp of the viewport
top, +1 when its bottom is within 64dp of the bottom, else 0).
While a drag is live, a 16ms JS interval in the Queue reads it,
steps the list 9dp per tick via `scrollToOffset` (clamped to
the content extent), mirrors the new offset into the scroll
shared value, and re-derives the target slot from the new
offset. The floating row's viewport position is the finger's
and does not change while scrolling - the slots pass beneath
it, which is the ItemTouchHelper feel. The list's own scroll
is disabled while a drag is live (`scrollEnabled`), as before.

### The drop and the commit handoff

On finalize, a cancelled drag (success=false) drops back at its
origin; otherwise the drop calls the EXISTING reorder path,
untouched: `reorderQueue({ fromIndex, toIndex })` with its
write lock, optimistic publish, and read-back verification.
The publication path is consumed exactly as the previous queue
consumed it - nothing in `src/player/queuing/*`,
`src/stores/player/queue.ts`, `src/services/playback.ts`, or
`src/player/controls.ts` changed.

The drag visuals hold their displaced arrangement after the
finger lifts until the commit's first publish replaces the
store queue; a layout effect in the Queue watches the queue
array's identity and clears the drag state (dragging index,
shared values, edge push) in the same commit the new order
renders. The rows' animated styles read the cleared values
pre-paint and return plain zero offsets with no animation
attached, so the displaced arrangement is replaced by the
identical committed arrangement with no visible snap and no
snap-back. A no-move drop (from === to) resets immediately. A
900ms safety timer bounds the hold: if no publish lands, it
journals `queue-drag reset forced - no publish within 900ms`
and resets anyway. Pickup and drop are journaled (`queue-drag`
entries) alongside the existing `queue-mount`/`queue-unmount`
entries; the drax-era `queue-probe` root-measure journaling is
removed with the library it measured. One bounded race, stated
plainly: if an unrelated publish replaced the queue array
before the reorder's own publish, the offsets clear a beat
early and the rows settle on the committed order a frame
sooner; the write lock makes the reorder's publish the first
in FIFO order in practice, so this is a corner, not the path.

### What was preserved

Whole-row long-press pickup at 120ms; tap-to-play with the taps
capped as before; scroll; the remove control never starting a
drag; the right-edge handle glyph as decoration; the live
counter following the playing entry by ID (queue-content's
contract and code are behavior-identical - only its Drax type
import, two type annotations, one now-unused Track type import,
and two comments that described the list as Drax's changed);
and the mount behavior from the last pass: `estimatedListSize`
from the window dimensions, `getFixedItemSize` declaring the
fixed 70dp row, the full-draw window for queues up to 80 rows
(platform default beyond), `recycleItems`, the `alwaysRender`
pin on the dragging index, `extraData` on the current index,
safe-area bottom padding, and the mount scroll to the playing
track gated on LegendList `onReady` plus 300ms with a 1200ms
fallback - with one addition: the mount scroll now defers
while a drag is live, so it cannot yank the list out from
under the finger (it retries on the fallback timer instead).

### Changed files

- src/components/Queue/index.tsx (rewritten: plain LegendList,
  own drag state and shared values, floating overlay row, edge
  auto-scroll driver, drop-commit handoff; Drax composable API,
  renderHoverContent, and the queue-probe journaling removed)
- src/components/Queue/components/track.tsx (rewritten drag
  wiring: pickup pans on body and grip strip, displacement
  animated style, passive mode for the floating copy; DraxView
  and DraxHandle gone - the grip is a plain view with the same
  styles; row content, taps, remove, and highlight unchanged)
- src/components/queue-content.tsx (drag event types now
  imported from components/Queue; unused Track type import
  removed; two comments updated to the own-drag construction)
- src/configs/styling/dimensions.ts (QUEUE_DRAG_LONG_PRESS_MS
  moved here from the deleted drax config)
- src/constants/build-stamp.ts (stamp bumped to
  `2026-12-08 own drag build`)
- package.json (`react-native-drax` dependency removed)
- DELETED: src/configs/styling/drax.ts,
  patches/react-native-drax+1.1.0.patch
- IMPLEMENTATION_NOTES.md and CURRENT_STATE.md (this section
  and the state update)

Fences held: player-content.tsx and player-sheet.tsx untouched
(the player is fixed on device); the seekbar untouched;
publication and queuing logic untouched except consuming the
existing reorder commit; navigation untouched; the interruption
handler and playback-intent.ts untouched; all text behavior
untouched. No new dependencies; one dependency removed.

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS (run on the final
  tree, after the last code edit).
- eslint on the five touched code files: 8 errors, all in
  pre-existing kinds. Queue/index.tsx: 6 errors, all
  shared-value immutability - JS-thread writes to shared
  values (the drag reset, the auto-scroll driver, the layout
  handler), the same write pattern and error kind
  player-sheet.tsx carries as its baseline; the file was clean
  before this pass because the drax construction kept its
  shared values inside the library. queue-content.tsx: exactly
  its 2 baseline errors (react-hooks/purity in QueueSubheader,
  react-hooks/set-state-in-effect in the mount effect), on
  lines this pass does not touch; an unused-import warning the
  type swap introduced was caught and fixed before delivery.
  track.tsx, dimensions.ts, and build-stamp.ts are clean. A
  refs-during-render error kind the first draft introduced
  (prop/data mirrors written during render) was likewise
  caught and fixed - the mirrors now sync in an effect.

### Device checks (his to run)

- Settings shows the build stamp `2026-12-08 own drag build`.
- Open the queue: first paint is complete (rows whole
  immediately, no blank or doubled text).
- Press and hold ANYWHERE on a row (the Worst Luck test from
  his Tempus recordings): the row lifts as a solid, fully
  visible copy under the finger and follows it 1:1; the other
  rows open the target slot live as it travels; the header
  counter follows the playing entry; release drops it in the
  shown slot and the order sticks.
- A plain tap still plays; a scroll still scrolls; the remove
  control still removes and never starts a drag.
- Drag a row to the top or bottom edge and hold: the list
  auto-scrolls and the target slot keeps moving with it.

## Drag visual fix pass (2026-12-08, late night), build stamp `2026-12-08 drag visual fix`

### Why this pass

His verdict on the own-drag build (recording, 2026-12-08
22:15): "Well... I mean it works? But it's still not doing
right." The own-drag construction works functionally for
the first time (pickup on the row body, drops commit real
reorders, the counter follows tapped songs to their new
positions by ID), but two defects remained:

- (A) The lifted row renders DOUBLED with its origin cell
  at pickup and around slot crossings: two cover thumbnails
  and two copies of the title/artist text overlapped at the
  slot with a small vertical offset, instead of one clean
  floating row over an empty slot.
- (B) His follow-up at 22:17: "It plays the wrong songs
  after reshuffling them in the queue." His ears are the
  evidence: after drags reorder the queue, playback does
  not match the displayed rows, while every UI surface
  (counter, highlight, pinned bar) agrees with the display.

### Frame evidence (extracted with ffmpeg and read)

Two recordings, read from the files themselves:

- `57771026...mp4` (32.4 seconds, Archive Mix queue, 100
  songs, own-drag build): the WAIT FOR U drag, below as the
  audit's test case. Dense extraction at 10 fps around the
  drag (20.5s to 25.0s): the long-press sits on WAIT FOR U
  at its origin slot (single copy); mid-drag the row rides
  the finger at successive slot positions (one slot up at
  about 22.4s with Low Life displaced into the origin slot;
  two slots up at about 23.0s with Shit On You and Low Life
  displaced), sitting exactly on the slot grid; one frame
  at about 23.3s catches two adjacent slots momentarily
  unpainted during the drop settle; by 23.5s the settled
  order reads Tiramisu, WAIT FOR U, Shit On You, Low Life,
  Good Love, with Good Love playing at counter 51
  throughout.
- `f4f210fe...mp4` (52.8 seconds, same queue and build):
  Trapped in the Sun dragged DOWN one slot at about 23s to
  26s (pickup at the origin, single copy; mid-drag the
  origin slot reads empty and the floating row overlaps the
  next cell as the finger travels; settle puts Stick Talk
  above Trapped in the Sun); a later frame (about 28s)
  again catches two adjacent slots (Trapped in the Sun,
  Sorry) momentarily unpainted around a subsequent drag's
  settle.

What the frames do and do not show, stated plainly: at
10 fps sampling no frame isolates two separated copies of
the dragged row, and in steady travel the floating row
aligns exactly with the slot grid (no constant offset in
any direction; the overlay's origin is the Queue root,
which the list fills, and dragTop is the same
index-times-70-minus-scroll arithmetic the list itself
uses, so there was no fudge constant to remove). The
doubling he sees live at pickup and at crossings is a
sub-100ms overlap: the overlay mounts from a JS state
commit while the origin cell's blanking rode only its
Reanimated animated style on the UI thread, and the two
painters land in different frames, the cell copy still
visible a few pixels into the overlay's travel (which is
exactly the reported small vertical offset). His eyes on
the device outrank the stills for an event of that size;
the construction fix below removes the overlap window
rather than arguing with the report. The settle's
two-slot unpainted frame is frame-verified in both
recordings: after the drop commit publishes, LegendList
reassigns containers to the new data and a reassigned
container paints at opacity 0 until its layout is ready
(library behavior, read in the installed
@legendapp/list 3.9.4 source).

### (A) The visual fix: blank the dragged cell in the render path too

The dragged cell's invisibility no longer rides solely on
the displacement animated style. Components/Queue now
carries its draggingIndex state into the list's extraData
(a useMemo pair, { currentIndex, draggingIndex };
LegendList feeds extraData into every item's render
inputs, so a change re-renders the visible cells), and
renderItem passes a `dragHidden` flag to the dragged
row, which renders its root at plain-style opacity 0
(styles.itemDragHidden, ahead of the animated style in
the style array). The pickup commit (setDraggingIndex)
now blanks the cell and mounts the floating overlay in
the SAME React commit, and the drop-commit clear unblanks
it the same way; the animated style's opacity 0 remains
as the second layer. Exactly one visible copy of the
dragged row at every moment is then a property of the
commit structure, not of two painters happening to agree
on timing. Nothing else in the drag construction changed:
pickup gesture, displacement math, slot detection, edge
auto-scroll, the drop handoff, the 900ms safety reset, and
all mount behavior are as the own-drag pass left them.

### (B) The order audit: displayed order = store order = engine order

THE TEST CASE (frame-verified, the 32.4s recording
above). Archive Mix queue, 100 songs. Displayed order
before the drag (1-based positions, anchored on the
counters in the frames): 45 Cut U Off (cut row at the top
of the window), 46 WHERE I'M FROM, 47 Tiramisu, 48 Shit
On You, 49 Low Life, 50 WAIT FOR U, 51 Good Love, 52 100
Shooters, 53 OATH, 54 Opening, 55 We Got Hood Love.
Anchors: Low Life played at counter 49 and Good Love at
counter 51 before and during the drag. THE DRAG: WAIT
FOR U (0-based index 49) moves UP two slots in the
displayed order, passing Low Life and Shit On You.
Settled displayed order: 47 Tiramisu, 48 WAIT FOR U, 49
Shit On You, 50 Low Life, 51 Good Love. Afterward his
taps (per the main agent's reading of the same file):
WAIT FOR U plays at counter 48, Low Life at counter 50,
Good Love at counter 51; highlight, pinned bar, and
counter agree with the displayed order on every tap. The
UI is fully self-consistent. His report stands: the AUDIO
is wrong after the reshuffle.

WITHDRAWN EVIDENCE, recorded so it is never reused: an
earlier account of a Gucci Mane artist-shuffle queue (214
songs, a Lemonade drag) was the main agent narrating
frames that did not belong to the video file. It is
withdrawn in full, including its "visually cancelled
drag" framing, and is not a device finding. The test case
above is the audit's only scenario.

THE AUDIT, target by target:

1. What the commit executes vs what the store publishes.
   The drag computes from/to by center-based slot
   detection and hands them unchanged to reorderQueue
   (handleDrop is a pass-through; journal carries both:
   queue-drag `drop from= to=` on the drag side and
   queue-reorder `event from= to=` on the commit side).
   The store publishes idsAfterMove(prevIds, from, to)
   (splice out, splice in: the dragged entry's final
   index is `to`). The engine operation was
   TrackPlayer.move(from, to).
2. TrackPlayer.move's index semantics (CONVICTED, native
   source). react-native-track-player 4.1.2's Android
   MusicService.move delegates to KotlinAudio v2.1.0's
   QueuedAudioPlayer (the version its build.gradle pins,
   com.github.doublesymmetry:kotlinaudio:v2.1.0; source
   read at that tag). Its move() is:
   `exoPlayer.moveMediaItem(fromIndex, toIndex)`, then
   `queue.removeAt(fromIndex)`, then
   `queue.add(if (toIndex > fromIndex) toIndex else toIndex - 1, item)`.
   One call maintains TWO order representations with two
   different permutations: the ExoPlayer timeline (what
   actually plays) gets the raw indices, while the
   player's own queue list (what items returns, hence
   what RNTP's getQueue() reads back: MusicModule.getQueue
   resolves musicService.tracks, which is player.items)
   gets the item re-inserted at toIndex for a downward
   move but toIndex - 1 for an upward one. The two cannot
   both be the arrayMove permutation the store publishes:
   for an upward drag like the test case (49 to 47), the
   list-side update lands the track one slot off from the
   splice model, so one of the engine's two orders
   diverges from the displayed order by exactly one slot
   around the dragged track, and the read-back (which
   reads the list) cannot see the timeline's side of it.
   The tap path then masks the divergence exactly as
   observed: a tap resolves the tapped entry's index in
   the STORE and commands the engine by that index, while
   publication names the tapped row's record, so the UI
   names the tapped song whichever song the engine's
   order actually holds at that index; the reconciler's
   sync reads the same list getQueue() reads, so it never
   exposes the difference either.
3. Why the read-back verification did not catch it
   (CONVICTED, our code). The verification compared the
   first read-back against the expected permutation, but
   on a mismatch it re-read ONCE and then committed the
   second read EITHER WAY: no second comparison against
   the expected (displayed) order, and no journal entry
   stating that the settled engine order diverged from
   the displayed one. A verification that cannot fail
   loudly is not a verification.
4. Successive drags and the drag's own accounting
   (CLEARED). The drag holds no local order: pickup reads
   the row's index against the store's published data,
   displacement is visual only, and the next drag starts
   from the published store order. Center-based slot
   detection and the visual target slot are the same
   accounting (the displaced rows open exactly the slot
   dragTarget names, and the settled frames show the drop
   landing in the shown slot). The divergence was below
   the drag, in the engine operation and the toothless
   verification, not in what the drag asked for by index.

FLAGGED, OUT OF THIS PASS'S SCOPE: the shuffle
(services/playback.ts, applyUpcomingOrder) also permutes
the engine with TrackPlayer.move, and it only ever moves
tracks UP (fromPos > targetPos), the divergent direction;
it re-reads getQueue() (the list) as it goes, so the same
list-versus-timeline split can in principle leave the
shuffled playback order different from the order the
store later publishes from the same list. playback.ts is
fenced publication machinery for this pass and was not
touched; this is recorded for a follow-up decision.

### (B) The fix: remove plus insert, and a verification that can fail

- The engine reorder inside reorderQueue is now a REMOVE
  plus an INSERT: TrackPlayer.remove([fromIndex]), then
  TrackPlayer.add(dragged, toIndex) with the dragged
  entry's own track object. In the same KotlinAudio
  source, remove applies queue.removeAt(index) and
  exoPlayer.removeMediaItem(index), and add at an index
  applies queue.addAll(atIndex, ...) and
  exoPlayer.addMediaSources(atIndex, ...): the identical
  single-index operation on both representations, no
  index-semantics gap. Removing the entry and inserting
  it at toIndex in the shrunken queue lands it at exactly
  toIndex in the list AND the timeline: the idsAfterMove
  permutation, for either direction, any distance, by
  construction. If the insert ever failed after the
  remove landed, the entry is re-added at the end of the
  engine queue (never lost) and the verification below
  publishes the truth loudly.
- Dragging the PLAYING entry: removing the engine's
  current item would advance playback, so that case
  captures position and play state first and, after the
  insert, skips back to the entry at its new slot with
  the captured position (and resumes if it was playing).
  Journaled as `playing entry restored`. (Device check
  below: dragging the playing song is the one case whose
  continuity this pass could not verify from code alone.)
- The verification now compares the read-back against
  the DISPLAYED order (the optimistic publication's
  permutation) entry by entry over the full ID sequence;
  a mismatch re-reads on a bounded loop (up to 3
  re-reads, 60ms apart) until the read-back matches or
  the reads settle; every divergence journals BOTH order
  signatures (`readback divergence reread=N expected
  sig=... actual sig=...`), a settled divergence is
  journaled as `readback DIVERGENCE settled ... -
  publishing engine order`, and a convergence after
  re-reads is journaled too. The final publish is
  unchanged in design (the read-back wins on any
  disagreement with the store); what changed is that its
  silence now means the engine's list, and by the
  remove-plus-insert construction the engine's timeline,
  both equal the displayed order entry by entry.
- The invariants this restores, for any drag (multi-slot
  crossings and successive drags included): (1) a drop
  whose displayed order equals the pickup order commits
  nothing (the drag already short-circuits from === to,
  and the commit's permutation now comes from the same
  slot accounting that produced the displayed settle);
  (2) the committed permutation is the displayed
  permutation, verified against the engine's read-back
  entry by entry, with both signatures journaled on any
  divergence; (3) successive drags start from the
  published store order only, which the audit cleared and
  this pass did not change.

The publication machinery's design is untouched: write
lock, optimistic publish, read-back mechanism,
commitNowPlayingById, the sync and its generation guard.
What changed is what the drag's commit asks the engine
to do, and what its verification accepts as proof.

### Changed files

- src/components/Queue/index.tsx: listExtraData (drag
  state in the list's extraData) and the dragHidden prop
  in renderItem; header note. Nothing else.
- src/components/Queue/components/track.tsx: the
  dragHidden prop and the plain-style itemDragHidden
  blanking in the drag branch; docs. Gestures,
  displacement, tap/remove semantics untouched.
- src/player/queuing/reorder.ts: the engine reorder is
  remove plus insert (with the playing-entry capture and
  restore), and the read-back verification is the bounded,
  divergence-journaling comparison above; header note.
  Lock, optimistic publish, anchor derivation, abort
  reconciliation untouched.
- src/constants/build-stamp.ts: `2026-12-08 drag visual
  fix`.
- No new dependencies; package.json unchanged (no npm
  install needed); no files deleted.

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS (final
  tree).
- eslint on the four touched files: 6 errors, all in
  Queue/index.tsx, all the pre-existing
  react-hooks/immutability kind on JS-thread shared-value
  writes (the file's own-drag baseline count and kind;
  the flagged lines are the drag reset, the auto-scroll
  driver, the scroll and layout handlers, none of them
  lines this pass touched). track.tsx, reorder.ts, and
  build-stamp.ts are clean.

### Device checks (his to run)

- Settings shows the build stamp `2026-12-08 drag visual
  fix`. No npm install needed for this one; no files to
  delete.
- The WAIT FOR U test, the audit's test case: in a long
  queue, long-press a song two slots below another and
  drag it UP two slots. During the drag there is exactly
  one copy of the row, riding the finger; the origin slot
  is empty; the rows it passes open the target slot. Drop
  it, then tap the dragged song and each song it passed:
  every tap must SOUND like the row tapped (the ears are
  the check the UI cannot fake). Repeat with a DOWNWARD
  drag across two slots, and with two drags back to back.
- Drag the PLAYING song to a new slot: it should keep
  playing from where it was, at its new position, and
  the counter should follow it.
- Tap, scroll, and remove behavior unchanged; a plain
  tap still plays, the remove control still removes and
  never starts a drag.
- If a wrong song ever sounds after a drag, the
  diagnostics journal (Settings, Playback diagnostics)
  now carries the proof either way: queue-reorder entries
  with the drag's from/to, the engine remove+insert
  result, and, on any divergence, both order signatures.
  An export after such a drag settles the mechanism
  instead of another round of frame reading.

## Merged queue fix pass (2026-12-09), build stamp `2026-12-09 merged queue fix`

### Why this pass: two lines of work, one tree

On 2026-12-09 DeGarrius took the code to an external
Claude session, which fixed the album-art issue on his
side (player), and reported back: "now the only issue
that remains is the issue with the queue." He then sent
his Windows tree over (zip), and the working copy was
RECONCILED to it: his tree is now the baseline. Diffing
his tree against the own-drag delivery zip verified
exactly four changes from that Claude session (build
stamp `2026-12-09 claude hold fix`), recorded here with
attribution:

1. src/components/player-content.tsx: a recenterCommit
   mask for the wrong-cover frame during the art
   recenter. (The player half of Claude's work; this
   pass does not touch the player at all.)
2. src/components/Queue/components/track.tsx: the tap
   handlers take a success flag - a press held past the
   tap window FAILS the tap and may no longer skip or
   remove; only a succeeded tap acts.
3. src/components/Queue/index.tsx: (a) the mount scroll
   seeds BOTH scroll mirrors (the JS ref and the UI
   shared value) with the computed clamped offset and
   scrolls by offset, closing the window where drag math
   believed scroll was 0 while the list already sat at
   the playing row; (b) rows are keyed by unique queue
   ENTRY ID on the full queue, occurrence keys only for
   filtered rows; (c) recycleItems={false}, so a recycled
   cell cannot rebind props under a live gesture and
   separate the finger's row from its captured index.
4. src/player/queuing/reorder.ts: (a) a stale-index
   guard - an out-of-bounds from/to is rejected and
   journaled; (b) the optimistic queue is built by
   POSITIONAL SPLICE of the actual entry, never by
   rebuilding through a Map keyed by song ID (lossy with
   duplicate songs).

Meanwhile the drag visual fix pass (previous section,
built 2026-12-08 late night, stamp `2026-12-08 drag
visual fix`) had been built in the assistant's line of
the tree - a line DeGarrius never installed. That is why
the queue issues were still open in his 2026-12-09
device test (the MOTTO recording): his installed build
carried the own-drag construction WITHOUT the doubling
fix and WITHOUT the remove-plus-insert reorder, while
the album art he saw fixed was Claude's, from the tree
he was actually running. This pass merges the two lines:
the drag visual fix applied onto the reconciled
baseline, with every Claude change above preserved
exactly. Both lines of work are present in the result,
stated file by file below.

### The merge, file by file

- src/components/Queue/index.tsx: the list's extraData
  now carries { currentIndex, draggingIndex } (a useMemo
  pair; LegendList feeds extraData into every item's
  render inputs), and renderItem passes a `dragHidden`
  flag for the dragged row, so the dragged cell blanks
  through the render path in the SAME React commit that
  mounts the floating overlay - the doubling fix of the
  2026-12-08 pass. Composition with Claude's changes:
  the entry-ID keys, recycleItems={false}, and the
  dual-mirror mount scroll seeding are untouched, and
  the dragHidden input keys off the dragged ENTRY's ID
  (queueEntryIds at the dragged index - the same
  identity the keys use), never a bare song ID, so with
  the same song queued twice only the dragged copy
  blanks; a positional fallback covers the (never
  draggable) filtered case.
- src/components/Queue/components/track.tsx: the
  `dragHidden` prop and the plain-style itemDragHidden
  blanking in the drag branch (applied ahead of the
  displacement animated style, which remains as the
  second layer). Claude's success-flag tap handlers are
  untouched - the drag visual fix line's older tap form
  was deliberately NOT carried over.
- src/player/queuing/reorder.ts: the engine reorder is
  REMOVE plus INSERT (TrackPlayer.remove([fromIndex]),
  then TrackPlayer.add(dragged, toIndex); a failed
  insert re-adds the entry at the end so it is never
  lost), replacing TrackPlayer.move - convicted from
  RNTP 4.1.2 / KotlinAudio v2.1.0 native source: move()
  applies the raw indices to the ExoPlayer timeline but
  re-inserts at toIndex - 1 for an upward move in the
  queue list getQueue() reads back, so the engine's two
  orders diverge by one slot on any upward drag and the
  read-back can never see the timeline. Remove and
  insert apply the identical single-index operation to
  both orders. Dragging the PLAYING entry captures
  position and play state first and restores them at
  the new slot after the insert (journaled as
  `playing entry restored`). The verification now
  compares the read-back against the DISPLAYED order
  (the optimistic publication's permutation) ENTRY BY
  ENTRY: where the store's entry IDs are aligned with
  the pre-drop queue, the comparison runs on ENTRY
  identity (the read-back's entries reconciled against
  the pre-drop ones via reconcileQueueEntryIds), falling
  back to the positional song-ID sequence otherwise -
  a bare song-ID sequence cannot distinguish duplicate
  entries. A mismatch re-reads on a bounded loop (3
  re-reads, 60ms apart); every divergence journals BOTH
  full order signatures under `queue-reorder`, and a
  settled divergence is journaled as a DIVERGENCE and
  forces the final publish to commit the engine's order
  even when the song-ID signatures agree (the duplicate-
  copies-swapped case the signature alone cannot see),
  so the app never displays an order the engine does
  not hold. Claude's stale-index guard and positional-
  splice optimistic publish are exactly as they were;
  the write lock, generation guard, and
  commitNowPlayingById design are untouched. The
  shuffle path (applyUpcomingOrder in
  services/playback.ts) still uses TrackPlayer.move and
  remains flagged for DeGarrius's decision, untouched.
- src/constants/build-stamp.ts: `2026-12-09 merged
  queue fix`.
- src/components/player-content.tsx and
  src/components/player-sheet.tsx: NOT TOUCHED.
  Claude's recenterCommit art fix stands exactly as
  delivered in his tree.

One reconciliation stray, recorded plainly:
src/components/app-tabs.web.tsx arrived with his tree
and failed the typecheck. It is stock Expo template
code, imported by nothing in src/, present in no
delivered tree (the own-drag and drag-visual-fix zips
contain no such file), and web-only, so it never
reaches the Android app. It was removed from the
working copy so the tree typechecks; extract-over will
not remove it from his side, where it is equally inert
(it would only fail a local `npx tsc` run there).

### Verification

- `npx tsc --noEmit`: PASS (after the template stray's
  removal; it was the tree's only error).
- `npx expo export --platform android`: PASS.
- eslint on the four touched files: 7 errors, all in
  Queue/index.tsx, all the pre-existing
  react-hooks/immutability kind (JS-thread shared-value
  writes). The drag visual fix line carried 6; the
  seventh is the mount scroll's shared-value seed write,
  which is Claude's change 3(a) preserved exactly (that
  line scrolled by index and never wrote the mirror).
  No error sits on a line this merge wrote. track.tsx,
  reorder.ts, and build-stamp.ts are clean.
- No new dependencies; package.json unchanged (no npm
  install needed for the delivery); no files deleted
  from his side by this pass.

### Device checks (his to run)

- Settings shows the build stamp `2026-12-09 merged
  queue fix`. No npm install needed; no files to
  delete.
- Drag a song UP two slots, then DOWN two slots: during
  each drag exactly one copy of the row rides the
  finger and the origin slot sits empty; the drop lands
  in the shown slot and sticks.
- After each drag, tap the dragged song and each song
  it passed: every tap must SOUND like the row tapped -
  the ears are the check the UI cannot fake.
- Drag the PLAYING song once: it should keep playing
  from where it was, at its new slot, counter
  following.
- In a queue that contains the SAME SONG TWICE, drag
  one copy: only that copy blanks and rides the finger,
  and afterward each copy plays as itself (duplicates
  were one of the convicted mechanisms on both sides of
  this merge).
- Tap, scroll, and remove behavior unchanged; a press
  held to the pickup threshold must never also skip or
  remove on release (Claude's success-flag contract).
- If a wrong song ever sounds after a drag, the
  diagnostics journal (Settings, Playback diagnostics)
  now carries queue-reorder entries with the drag's
  from/to, the engine remove+insert result, and, on any
  divergence, both full order signatures - an export
  settles the mechanism.

## Playing drag hold pass (2026-12-09), build stamp `2026-12-09 playing drag hold`

### Why this pass: the interim successor publishes and sounds

Device verdict on the merged queue fix build (his recording,
2026-12-09 09:54, 4.9 seconds, frames extracted with ffmpeg
and read; his words: "That worked, kind of, but now, it will
play another song for a split second before it plays the
right song"). The merge itself works: in a 20-song 'Continue
track list' queue, Still Alright (Joyner Lucas), the active
track at 10 of 20, drags up one slot and settles at 9,
counter following, displayed order and highlight correct, no
doubling. The one remaining defect is scoped to moving the
PLAYING entry:

- f006: Still Alright settled at 9 of 20, everything correct.
- f010: the engine's active track has flickered to Dollar
  Weight, the track that was Still Alright's ORIGINAL
  successor: Dollar Weight highlighted, counter 11 of 20,
  pinned bar naming Dollar Weight.
- f014: Still Alright active again at 9 of 20, settled
  correctly.

The clip's pinned bar shows a paused icon throughout, so the
flicker is a publication event even while paused; his ears
report the audible version when playing.

Mechanism, verified in code before fixing: the merged
reorder moves the playing entry by REMOVE plus INSERT.
`TrackPlayer.remove(activeIndex)` makes the engine advance
its active item to the removed track's original successor
and fire PlaybackActiveTrackChanged. The two event handlers
(queue-content.tsx, player-sheet.tsx) call
`commitNowPlayingById` synchronously, and it honestly
publishes the interim track (it resolves Dollar Weight
against the optimistically reordered store queue and lands
on its new index - the counter's 11 of 20 in f010 is that
publish, exactly). The insert and the restore skip then
re-activate the moved entry at its new slot, and the next
event publishes it (f014). Between remove and restore the
interim track IS the engine's active track: it publishes,
and when playing, it sounds. The engine sync was never the
leak - it takes the write lock and can only run after the
reorder's section, reading the settled state.

### The fix: pause across the operation, hold the publication

Scoped to playing-entry moves only (`prevIndex ===
fromIndex` inside the reorder's engine section); the
non-playing reorder path is byte-identical to the merged
build.

1. PAUSE ACROSS THE OPERATION (src/player/queuing/
   reorder.ts): position and play state are captured as
   before; then, still inside the write lock and BEFORE
   the remove, the reorder now calls `TrackPlayer.pause()`
   and the engine stays paused through remove + insert +
   restore skip. The restore is unchanged - skip to the
   new slot at the captured position, `play()` afterward
   if and only if it was playing - so nothing can sound
   from the interim active item, and the end state (order,
   counter by entry, highlight, position, play state) is
   identical to the merged build's correct settle. A
   refused pause is caught and journaled by proceeding:
   the publication hold below still stands.
2. PUBLICATION HOLD (src/player/queuing/write-lock.ts +
   src/player/queuing/index.ts): a hold record
   (`beginNowPlayingHold` / `endNowPlayingHold` /
   `activeNowPlayingHold`) lives in the write-lock module,
   the reorder's existing lock/generation machinery. The
   reorder sets it - naming the moved track's ID and its
   destination index - in the same breath as the pause,
   and releases it in a `finally` at the end of the locked
   section, so it spans verification as well and can never
   outlive the section. While it stands,
   `commitNowPlayingById` publishes nothing and returns
   false: an event naming anything but the moved entry at
   its destination is journaled under 'queue-reorder' as a
   held transient (`held transient id=... index=... during
   playing-entry move of id=... to=...`), so a diagnostics
   export proves the hold caught the interim. The reorder's
   own publications (optimistic publish, read-back
   verification, final publish) are direct store writes and
   are untouched - the final publish remains the
   operation's only publication, exactly as the brief
   required. A track change that arrives for another reason
   during the span (a genuine skip, a natural track end) is
   held the same way and reconciles afterward through the
   caller's engine sync, which queues behind the same write
   lock and publishes the settled truth - the generation
   guard's existing contract, not a new suppression.
   Begin and release are journaled under 'queue-reorder'
   (`playing-entry hold begin id=... from->to
   wasPlaying=... position=...`, `playing-entry hold
   released`).

### Preserved

Every Claude change in the reconciled baseline (player-
content untouched and fenced; track.tsx success-flag taps;
Queue/index.tsx scroll seeding, entry-ID keys,
recycleItems={false}, dragHidden extraData blanking) and
the merged reorder's remove+insert for non-playing entries,
stale-index guard, positional-splice optimistic publish,
and entry-by-entry verification with divergence journaling.
Write lock, generation guard, and commitNowPlayingById's
design untouched (the hold is a gate at its head, not a
redesign). The shuffle path's TrackPlayer.move remains
flagged, not touched. No new dependencies; package.json
unchanged (no npm install needed for the delivery); no
files deleted.

### Changed files

- src/player/queuing/write-lock.ts (the hold record and
  its three accessors)
- src/player/queuing/index.ts (the gate at the head of
  commitNowPlayingById + held-transient journaling)
- src/player/queuing/reorder.ts (pause + hold in the
  playing-entry branch, released in the section's finally;
  header account)
- src/constants/build-stamp.ts (`2026-12-09 playing drag
  hold`)

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS.
- eslint on the four touched files: clean, zero errors.
  (The pre-existing react-hooks/immutability errors live
  in Queue/index.tsx, which this pass did not touch.)

### Device checks (his to run)

- Settings shows the build stamp `2026-12-09 playing drag
  hold`. No npm install needed; no files to delete.
- With a song PLAYING, drag the PLAYING song up one slot,
  then down one slot: no other song sounds at any point,
  no other title flickers in the pinned bar or the
  highlight, and the song continues from the position it
  had reached, at its new slot, counter following.
- Repeat the same drags while PAUSED: no publication
  flicker - the highlight, counter, and pinned bar stay on
  the dragged song throughout.
- Drag a NON-playing song: behavior unchanged from the
  merged build (one copy rides the finger, origin slot
  empty, drop sticks, taps afterward sound like the rows
  tapped).
- If an interim song ever sounds or publishes again after
  a playing-song drag, export the Playback diagnostics:
  the journal now carries the hold's begin/release lines
  and a `held transient` entry naming the interim track
  the engine tried to activate - or, if the transient
  published anyway, the absence of a held-transient line
  beside the flicker is itself the evidence.

## Hold resume fix pass (2026-12-09), build stamp `2026-12-09 hold resume fix`

Two defects on the playing drag hold build, both from his
device report on the 2026-12-09 12:43 recording (Archive
Mix, 100 songs, Mastermind by Nas playing, dragged six
times: 4 to 5 to 6, up two to 4, then 5, 6, 7):

1. THE CLIP. Measured from the recording's own audio
   track (ffmpeg silencedetect at -45 dB plus 50 ms RMS
   windows): music starts at 2.53 s (he pressed play at
   about 0:02), then FOUR dropouts to digital silence land
   on playing-song drops: 9.20-9.50 s (0.30 s),
   11.08-11.45 s (0.37 s), 12.79-12.98 s (0.19 s),
   14.68-14.95 s (0.28 s). The first two drops show no
   silence of 50 ms or more. His words: "it kind of
   clipped out for a split second." (The frame at about
   0:11 in that recording, pinned bar showing paused, was
   this same pause window caught on camera.)
2. THE REWIND. His words: "The drop sticks so yeah that
   part's fine. But the audio drops and picks back up...
   it doesn't pick up where it really left off with the
   music, it's about a quarter of a second behind."

### The mechanisms (verified in the code)

- Pause span: the hold pauses the engine inside the
  locked section and the section's remaining work - the
  read-back verification loop, up to 3 re-reads at 60 ms -
  sat inside the span before the resume could be heard.
  On the slower commits that is the measured 190-370 ms
  of silence; the fast commits finished under the
  audibility threshold, which is why two drops did not
  clip.
- Stale capture: the hold build captured the position
  BEFORE issuing the pause (getPosition, then
  getPlaybackState, then pause - three engine round
  trips while the song kept playing). The restore then
  sought the captured point, which the song had already
  played roughly a quarter second past: an audible
  rewind on every playing-song drop.

### The fix (playing-entry branch of the reorder only)

- PAUSE FIRST, THEN CAPTURE. The branch now reads the
  play state, issues the pause, and only then reads the
  position off the settled engine. That post-pause read
  is the true last-heard stop point and is what the
  restore seeks. The pre-pause position is still read
  (one extra round trip before the pause) for the
  journal only; if the settled read fails, the restore
  falls back to it rather than losing the place.
- RESUME BEFORE VERIFICATION. After remove + insert, the
  restore skip lands, the moved track is CONFIRMED as the
  engine's active item (getActiveTrackIndex, with one
  corrective re-skip journaled on a mismatch; the
  confirmation is evidence, never a gate - a failed read
  cannot strand a playing song paused), and play() is
  issued immediately if it was playing - all before the
  first verification getQueue. Verification is read-only
  against the engine queue; nothing in it needs the
  engine paused. Item-4 audit: the restore is a single
  skip carrying its position - there is no separate
  seekTo on an already-active item, so no redundant seek
  existed to trim.
- PAUSE SPAN JOURNALED. The hold-begin line now carries
  stopPosition and prePausePosition (their difference is
  the overshoot the old capture order would have rewound
  by); the restore line carries position, activeIndex,
  and pauseSpanMs, the measured wall-clock span from the
  pause call to the resume, so a future recording's
  silences can be checked against the log line for the
  same drop.
- PUBLICATION HOLD UNCHANGED. It is independent of the
  audio pause and still spans the full locked section,
  verification included: begin in the branch, released in
  the finally, held transients journaled as before. No
  interim track may publish, same as the hold build -
  whose visual verdict (six drags, no interim ever
  publishing) this pass does not reopen.

### Preserved

The non-playing reorder path is byte-identical. All four
Claude changes (player-content recenter masking - the
player files remain fenced and untouched; tap success
gating; scroll-mirror seeding, entry-ID keys,
recycleItems={false}; stale-index guard and
positional-splice optimistic publish), the merged
remove+insert engine reorder, entry-by-entry verification
with divergence journaling, dragHidden same-commit
blanking. Write lock, generation guard, and
commitNowPlayingById design untouched. The shuffle path
still uses TrackPlayer.move - flagged for his decision,
not touched. No new dependencies; package.json unchanged
(no npm install); no files deleted.

### Changed files

- src/player/queuing/reorder.ts (playing-entry branch:
  pause-first position capture, active-item confirmation,
  resume before verification, pause-span journaling;
  header account)
- src/constants/build-stamp.ts (`2026-12-09 hold resume
  fix`)

### Verification

- `npx tsc --noEmit`: PASS.
- `npx expo export --platform android`: PASS.
- eslint on the two touched files: clean, zero errors.

### Device checks (his to run)

- Settings shows the build stamp `2026-12-09 hold resume
  fix`. No npm install needed; no files to delete.
- With a song PLAYING, drag the PLAYING song up and down
  several times and listen: no wrong song at any point
  (the publication hold still covers that), no audible
  clip or gap on the drops, and the song picks up where
  it actually stopped - no quarter-second rewind.
- In the Playback diagnostics journal, each playing-song
  drop's restore line should show pauseSpanMs well under
  the 190-370 ms spans the 12:43 recording measured, and
  the hold-begin line's stopPosition minus
  prePausePosition shows the overshoot the old capture
  order would have rewound by.
- Drag a NON-playing song: unchanged from the hold build.
  Repeat a playing-song drag while PAUSED: no publication
  flicker, as before.
