/**
 * Scraftie Music design system — theme engine (built 2026-12-08).
 *
 * Three themes, one token vocabulary. Every surface reads its colors
 * from the ACTIVE palette via useTheme() (src/hooks/use-theme.ts);
 * the palette is chosen by the persisted `theme` pref and switching
 * re-renders the whole app live, no restart.
 *
 * 1. "Midnight Vinyl" (Theme #1, decided 2026-11-27) — matte black,
 *    warm amber accent, vinyl record motif. Its values below are
 *    EXACTLY the original `Vinyl` object's values: selecting it
 *    changes nothing visually.
 * 2. "Aurora Glass" (Theme #2, filed 2026-11-27) — navy-teal
 *    gradient + glassmorphism. Core values are the filed
 *    `AuroraGlass` constant (kept verbatim below); tokens the filing
 *    did not specify are derived in its spirit and marked DERIVED.
 * 3. "Daylight Vinyl" (Theme #3, new 2026-12-08 — name is his to
 *    change) — the light mode he asked for: warm ivory/paper, deep
 *    ink text, the brand amber deepened until it stays legible on
 *    light grounds. NOT a naive invert of Midnight Vinyl.
 *
 * Logo rule (his, 2026-12-08): the logo mark is never tinted. Each
 * palette carries `logoVariant` — 'light-mark' renders the white
 * logo-header.png (for dark themes), 'dark-mark' renders the black
 * logo-header-black.png (for the light theme).
 */

import '@/global.css';

import { Platform } from 'react-native';

export type ThemeId = 'midnight-vinyl' | 'aurora-glass' | 'light';

export interface ThemePalette {
  id: ThemeId;
  /** Display name shown in Settings. */
  name: string;
  /** One-line description shown in Settings. */
  tagline: string;
  /** True for dark themes (drives the app background treatment). */
  isDark: boolean;
  /** Which logo asset variant this theme renders. Never a tint. */
  logoVariant: 'light-mark' | 'dark-mark';
  /** expo-status-bar style: 'light' = light content (dark themes). */
  statusBarStyle: 'light' | 'dark';

  background: string;
  backgroundRaised: string;
  backgroundElement: string;
  backgroundSelected: string;
  border: string;
  text: string;
  textSecondary: string;
  textFaint: string;
  /** The accent. Named `amber` for Midnight Vinyl; Aurora's teal
   *  and Daylight's deepened amber live in the same slot so every
   *  consumer stays theme-agnostic. */
  amber: string;
  amberBright: string;
  amberDim: string;
  amberWash: string;
  /** Foreground (text/icons) on amber-filled surfaces — the play
   *  button, avatar discs, save buttons. Replaces the hard-coded
   *  '#14100A' that used to be scattered through components. */
  onAccent: string;
  /** Subtle accent outline for Home cards. */
  cardBorder: string;
  danger: string;
  success: string;
  /** Switch track color when off (on = amberDim). */
  switchOffTrack: string;
  /** Unfilled progress/track line color (mini player, waveform). */
  progressTrack: string;
  /** Backdrop gradient stops (Aurora's filed design; derived for
   *  the other two — Midnight stays effectively flat matte). */
  gradientFrom: string;
  gradientTo: string;
  /** Translucent glass surface + its border (Aurora's filed design;
   *  derived equivalents for the other two). */
  glass: string;
  glassBorder: string;
  /**
   * "On-tint" text/icon colors (added 2026-12-08, fix pass): the
   * player renders its text over the artwork-tinted backdrop, which
   * is DARK in every theme (a sampled album color under a scrim).
   * Text over it must therefore be a light warm tone in every
   * theme — including Daylight, whose `text` token is deep ink for
   * light grounds and was illegible over the tint. For the two dark
   * themes these tokens simply equal the palette's existing text
   * values, so nothing changes there; Daylight gets its own light
   * set. Never pure white — warm tones in the family's voice.
   */
  textOnTint: string;
  textSecondaryOnTint: string;
  textFaintOnTint: string;
  /** Accent as TEXT over the dark tint (artist line, pill, active
   *  action states). Daylight's `amber` is deepened for ivory and
   *  goes muddy on a dark ground, so its on-tint accent is the
   *  vivid brand amber instead. */
  amberOnTint: string;
  /** Borders that sit over the tint (pill outline, queue strip). */
  borderOnTint: string;
  /** Unfilled waveform/track line over the tint. */
  trackOnTint: string;
  /**
   * Fill of the queue's dragged card (fix pass, 2026-12-08). MUST
   * be fully opaque in every palette: the token this replaces,
   * backgroundSelected, is a 14%-alpha glass color under Aurora,
   * which is why the lifted card showed the row beneath through
   * it. Never assign a translucent value here.
   */
  dragSurface: string;
  /**
   * Glass-bevel edge tones for the queue's current-row
   * highlight (correction pass, 2026-12-08 - his styling
   * choice at 16:12: the playing song's border should
   * resemble glass with a bevel, as if 3D). The highlight is
   * drawn as two stacked edges: `glassBevelLight` catches
   * the light on the top/left edges, `glassBevelDark` shades
   * the bottom/right edges and the outer ring. Values are
   * per-palette and tunable after device testing.
   */
  glassBevelLight: string;
  glassBevelDark: string;
}

/** Theme #1 — Midnight Vinyl. Values identical to the original Vinyl. */
export const MidnightVinyl: ThemePalette = {
  id: 'midnight-vinyl',
  name: 'Midnight Vinyl',
  tagline: 'Matte black, warm amber, vinyl motif.',
  isDark: true,
  logoVariant: 'light-mark',
  statusBarStyle: 'light',

  background: '#0A0908', // matte black, faintly warm
  backgroundRaised: '#14110D',
  backgroundElement: '#1C1813',
  backgroundSelected: '#2A2118',
  border: '#2E2620',
  text: '#F5EFE6',
  textSecondary: '#A79B8A',
  textFaint: '#6E6355',
  amber: '#F5A524', // warm amber accent
  amberBright: '#FFB84D',
  amberDim: '#8A5E14',
  amberWash: 'rgba(245, 165, 36, 0.14)',
  onAccent: '#14100A',
  cardBorder: 'rgba(245, 165, 36, 0.30)',
  danger: '#FF7B72',
  success: '#7BC47F',
  switchOffTrack: '#3A342C',
  progressTrack: '#33291D',
  // DERIVED for Midnight: the matte backdrop is effectively flat —
  // the stops just run background to raised so a gradient render is
  // indistinguishable from the solid matte it replaces.
  gradientFrom: '#0A0908',
  gradientTo: '#14110D',
  glass: 'rgba(245, 165, 36, 0.05)',
  glassBorder: 'rgba(245, 165, 36, 0.30)',
  // On-tint = this palette's own text values (dark theme; the
  // player backdrop is dark, so nothing changes under Midnight).
  textOnTint: '#F5EFE6',
  textSecondaryOnTint: '#A79B8A',
  textFaintOnTint: '#6E6355',
  amberOnTint: '#F5A524',
  borderOnTint: 'rgba(245, 165, 36, 0.30)',
  trackOnTint: '#33291D',
  dragSurface: '#2A2118', // = backgroundSelected, which is opaque here
  // DERIVED bevel: warm light caught on amber glass; deep
  // brown-amber shade on the far edges.
  glassBevelLight: 'rgba(255, 205, 120, 0.65)',
  glassBevelDark: 'rgba(90, 58, 12, 0.80)',
};

/**
 * The original `Vinyl` export, kept as an alias of Midnight Vinyl so
 * any not-yet-migrated read still resolves to today's exact values.
 * New code should use useTheme() instead.
 */
export const Vinyl = MidnightVinyl;

/** Theme #2 (filed 2026-11-27): Aurora Glass — raw filed values. */
export const AuroraGlass = {
  background: '#071A26',
  gradientFrom: '#0B2A3C',
  gradientTo: '#0E3A34',
  glass: 'rgba(255, 255, 255, 0.08)',
  glassBorder: 'rgba(255, 255, 255, 0.16)',
  text: '#EAF6F6',
  textSecondary: '#9FC4C4',
  accent: '#39D0C4',
} as const;

/** Theme #2 as a full palette: filed values + DERIVED tokens. */
export const AuroraGlassTheme: ThemePalette = {
  id: 'aurora-glass',
  name: 'Aurora Glass',
  tagline: 'Navy-teal gradient, glass surfaces, teal accent.',
  isDark: true,
  logoVariant: 'light-mark',
  statusBarStyle: 'light',

  background: AuroraGlass.background, // filed
  backgroundRaised: AuroraGlass.gradientFrom, // DERIVED: the gradient's top stop is the raised ground
  backgroundElement: AuroraGlass.glass, // filed glass
  backgroundSelected: 'rgba(255, 255, 255, 0.14)', // DERIVED: glass, one step stronger
  border: AuroraGlass.glassBorder, // filed
  text: AuroraGlass.text, // filed
  textSecondary: AuroraGlass.textSecondary, // filed
  textFaint: '#6E9797', // DERIVED: textSecondary dimmed toward the background
  amber: AuroraGlass.accent, // filed accent in the accent slot
  amberBright: '#5FE3D8', // DERIVED: accent lifted
  amberDim: '#1E7A73', // DERIVED: accent deepened (switch tracks, borders)
  amberWash: 'rgba(57, 208, 196, 0.14)', // DERIVED: accent at Midnight's wash alpha
  onAccent: '#052A26', // DERIVED: deep teal-ink on the bright teal fill
  cardBorder: AuroraGlass.glassBorder, // filed
  danger: '#FF8A80', // DERIVED: Midnight's danger warmed to sit on navy
  success: '#7BC47F', // kept: reads fine on the navy ground
  switchOffTrack: 'rgba(255, 255, 255, 0.18)', // DERIVED: glass-strength track
  progressTrack: 'rgba(255, 255, 255, 0.14)', // DERIVED: glass-strength track
  gradientFrom: AuroraGlass.gradientFrom, // filed
  gradientTo: AuroraGlass.gradientTo, // filed
  glass: AuroraGlass.glass, // filed
  glassBorder: AuroraGlass.glassBorder, // filed
  // On-tint = this palette's own text values (dark theme).
  textOnTint: '#EAF6F6',
  textSecondaryOnTint: '#9FC4C4',
  textFaintOnTint: '#6E9797',
  amberOnTint: '#39D0C4',
  borderOnTint: 'rgba(255, 255, 255, 0.16)',
  trackOnTint: 'rgba(255, 255, 255, 0.14)',
  // OPAQUE deep teal (DERIVED): backgroundRaised lifted one step.
  // backgroundSelected is 14%-alpha glass and must never fill the
  // dragged queue card — the row beneath showed through it.
  dragSurface: '#14425C',
  // DERIVED bevel: pale aqua light on teal glass; deep
  // sea-green shade on the far edges.
  glassBevelLight: 'rgba(190, 255, 248, 0.55)',
  glassBevelDark: 'rgba(10, 60, 58, 0.70)',
};

/**
 * Theme #3 — "Daylight Vinyl" (new design, 2026-12-08; the name is
 * his to change). Warm ivory/paper grounds, deep warm-ink text, and
 * the brand amber DEEPENED for light grounds: as a text/interactive
 * accent #9A6206 holds ~4.5:1 on the ivory background, and filled
 * amber surfaces take warm-cream content (onAccent) at ~4.7:1.
 * Bright decorative amber lives in amberBright.
 */
export const DaylightVinyl: ThemePalette = {
  id: 'light',
  name: 'Daylight Vinyl',
  tagline: 'Warm ivory paper, deep ink, brand amber.',
  isDark: false,
  logoVariant: 'dark-mark',
  statusBarStyle: 'dark',

  background: '#F7F1E5', // warm ivory, never clinical white
  backgroundRaised: '#FFFDF7', // paper white — raised cards sit lighter than the ground
  backgroundElement: '#EFE6D3', // deeper parchment for elements/inputs
  backgroundSelected: '#E6D9BE',
  border: '#D8CBB0',
  text: '#211A10', // deep warm ink
  textSecondary: '#5F5340',
  textFaint: '#8A7A5C',
  amber: '#9A6206', // brand amber, deepened until it is legible as text on ivory
  amberBright: '#D98E0B', // the vivid amber, for decorative/fill use
  amberDim: '#CBA35C',
  amberWash: 'rgba(154, 98, 6, 0.12)',
  onAccent: '#FFF8EA', // warm cream on the deepened-amber fill
  cardBorder: 'rgba(154, 98, 6, 0.35)',
  danger: '#C0362C', // deepened for light grounds
  success: '#2E7D32', // deepened for light grounds
  switchOffTrack: '#CFC2A8',
  progressTrack: '#E0D3B6',
  gradientFrom: '#FBF7EE',
  gradientTo: '#F1E7D2',
  glass: 'rgba(255, 255, 255, 0.55)',
  glassBorder: 'rgba(154, 98, 6, 0.18)',
  // On-tint: the player backdrop is dark even in the light theme,
  // so these are warm LIGHT tones (never the ink tokens above, and
  // never pure white). The accent is the vivid brand amber, not
  // the deepened ivory-ground amber.
  textOnTint: '#F7F0DF',
  textSecondaryOnTint: '#D9CEB6',
  textFaintOnTint: '#AB9C80',
  amberOnTint: '#FFB84D',
  borderOnTint: 'rgba(245, 165, 36, 0.35)',
  trackOnTint: 'rgba(247, 240, 223, 0.28)',
  dragSurface: '#E6D9BE', // = backgroundSelected, which is opaque here
  // DERIVED bevel: near-white light on ivory glass; soft
  // umber shade on the far edges (kept gentle on paper).
  glassBevelLight: 'rgba(255, 255, 255, 0.90)',
  glassBevelDark: 'rgba(120, 90, 30, 0.45)',
};

export const THEMES: Record<ThemeId, ThemePalette> = {
  'midnight-vinyl': MidnightVinyl,
  'aurora-glass': AuroraGlassTheme,
  light: DaylightVinyl,
};

/** Selector order in Settings: dark flagship, dark alt, light. */
export const THEME_ORDER: ThemeId[] = ['midnight-vinyl', 'aurora-glass', 'light'];

export function themeById(id: string | undefined | null): ThemePalette {
  if (id && id in THEMES) return THEMES[id as ThemeId];
  return MidnightVinyl;
}

/**
 * Legacy Expo-template color map, kept for ThemedText/ThemedView
 * compat. Both schemes resolve to Midnight Vinyl values, as before;
 * themed surfaces in the app read the active palette via useTheme().
 */
export const Colors = {
  light: {
    text: Vinyl.text,
    background: Vinyl.background,
    backgroundElement: Vinyl.backgroundElement,
    backgroundSelected: Vinyl.backgroundSelected,
    textSecondary: Vinyl.textSecondary,
  },
  dark: {
    text: Vinyl.text,
    background: Vinyl.background,
    backgroundElement: Vinyl.backgroundElement,
    backgroundSelected: Vinyl.backgroundSelected,
    textSecondary: Vinyl.textSecondary,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'serif',
    rounded: 'var(--font-rounded)',
    mono: 'ui-monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** No bottom tab bar in the redesign — nothing needs to clear one. */
export const BottomTabInset = 0;
export const MaxContentWidth = 800;
