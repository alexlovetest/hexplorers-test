import { Color } from 'three/src/math/Color.js';
import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { SRGBColorSpace } from 'three/src/constants.js';
import type { PlayerColor } from '../../engine';

type Palette = { base: string; light: string; dark: string; trim: string; ui: string };

/**
 * Player colours. base, light (walls), dark (roofs) and trim are vertex colours, which the
 * piece material squares (see vertexAlbedo), so they are stored as square roots of the colours
 * they render as: walls red #b6322b, amber #e89629, blue #305eb7, ivory #ece4d2, with roofs a
 * step darker. `ui` is the same colour as the HUD shows it, a little brighter, as the lit walls
 * read on the board. The orange player is an amber, so it never reads as a second red.
 *
 * The first four are tuned by hand; the other presets, and a colour a player picks for
 * themselves ('#rrggbb'), are worked out from their HUD colour by `derivePalette`.
 */
const PALETTES: Record<string, Palette> = {
  red: { base: '#c86861', light: '#d8756e', dark: '#b75a57', trim: '#f2e6d8', ui: '#d64534' },
  blue: { base: '#6b8ec8', light: '#739cd8', dark: '#6180b6', trim: '#efe8dc', ui: '#3f74d6' },
  white: { base: '#e9e3d6', light: '#f5f1e7', dark: '#c1b7ac', trim: '#6a5a48', ui: '#f2ede2' },
  orange: { base: '#e4b45a', light: '#f3c46c', dark: '#d4a346', trim: '#f4e8d6', ui: '#f2a12f' },
};

/** The presets offered on the title screen, in order, with the HUD colour of the derived ones. */
export const PRESET_COLORS: { id: PlayerColor; name: string; ui?: string }[] = [
  { id: 'red', name: 'Red' },
  { id: 'blue', name: 'Blue' },
  { id: 'white', name: 'Ivory' },
  { id: 'orange', name: 'Amber' },
  { id: 'purple', name: 'Violet', ui: '#8b55d6' },
  { id: 'teal', name: 'Teal', ui: '#16a093' },
  { id: 'rose', name: 'Rose', ui: '#e2639c' },
  { id: 'charcoal', name: 'Charcoal', ui: '#4a4c55' },
];

const _hsl = { h: 0, s: 0, l: 0 };

/** HUD lightness (sRGB) of a colour. */
function lightness(hex: string) {
  return new Color(hex).getHSL(_hsl, SRGBColorSpace).l;
}

/**
 * A palette from a HUD colour, following the hand-tuned four: walls render about 0.85 of its
 * lightness, roads 0.74 and roofs 0.62. Pale colours keep their walls nearly as pale and take
 * a greyer roof (darkening a pale colour in HSL would turn it yellow), and trim is cream on a
 * dark colour, brown on a pale one.
 */
function derivePalette(ui: string): Palette {
  const pale = smoothstep(lightness(ui), 0.72, 0.92);
  const step = (f: number, paleF: number, paleSat = 1) => {
    const c = new Color(ui);
    c.getHSL(_hsl, SRGBColorSpace);
    c.setHSL(_hsl.h, _hsl.s * lerp(1, paleSat, pale), _hsl.l * lerp(f, paleF, pale), SRGBColorSpace);
    // Stored as the square root of the colour it renders as (see above).
    c.setRGB(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b));
    return `#${c.getHexString()}`;
  };
  return { base: step(0.74, 0.86), light: step(0.85, 0.97), dark: step(0.62, 0.56, 0.35), trim: pale > 0.5 ? '#6a5a48' : '#f2e6d8', ui };
}

for (const p of PRESET_COLORS) if (p.ui) PALETTES[p.id] = derivePalette(p.ui);

let GREY: Palette | null = null;
/** The players' own colours derived so far, oldest first (see PLAYER_PALETTE). */
const owned: string[] = [];

/** Any player colour's palette: a preset's, or one derived (once) from a '#rrggbb' of their own. */
export const PLAYER_PALETTE: Record<PlayerColor, Palette> = new Proxy(PALETTES, {
  get: (t, k) => {
    if (typeof k !== 'string') return Reflect.get(t, k);
    if (t[k]) return t[k];
    // Only a colour of a player's own is kept; anything else gets a grey, not a new entry. (At
    // most a few dozen of them: the set-up page's colour picker asks for every colour it passes.)
    if (/^#[0-9a-f]{6}$/i.test(k)) {
      if (owned.length >= 32) delete t[owned.shift()!];
      owned.push(k);
      return (t[k] = derivePalette(k));
    }
    return (GREY ??= derivePalette('#888888'));
  },
});

/** Pale colours (ivory, or a pale one of a player's own) take lighter timber beams in 3D. */
export const isPaleColor = (color: PlayerColor) => lightness(PLAYER_PALETTE[color].ui) > 0.75;

/**
 * WCAG 2.1 relative luminance check for HUD lettering on player badges (avatars, initials, crests):
 * above 0.179, dark ink (#2b2118) holds higher contrast than pure white (fixing amber, orange, sky,
 * and bright custom colours that have HSL lightness near 0.5 but high green/yellow luminance).
 */
export function isLightHudColor(color: PlayerColor): boolean {
  const hex = PLAYER_PALETTE[color].ui;
  const ch = (i: number) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5) > 0.179;
}

/** Two player colours too alike to tell apart on the board. */
export function colorsClash(a: PlayerColor, b: PlayerColor) {
  const x = new Color(PLAYER_PALETTE[a].ui), y = new Color(PLAYER_PALETTE[b].ui);
  x.getHSL(_hsl, SRGBColorSpace);
  const [h, s, l] = [_hsl.h, _hsl.s, _hsl.l];
  y.getHSL(_hsl, SRGBColorSpace);
  const dh = Math.min(Math.abs(h - _hsl.h), 1 - Math.abs(h - _hsl.h));
  if ((l > 0.85 && _hsl.l > 0.85) || (l < 0.22 && _hsl.l < 0.22)) return true;
  // Greys compare by lightness alone.
  if (Math.min(s, _hsl.s) < 0.18) return Math.abs(l - _hsl.l) < 0.18;
  return dh < 0.06 && Math.abs(l - _hsl.l) < 0.25;
}

/**
 * Each seat's mark (circle, triangle, square, diamond, star, cross), so up to six players can be
 * told apart by more than colour: on a wooden plaque in each building's front gable, and beside
 * them in the HUD (see ui/SeatMark.tsx).
 */
export const SEAT_MARKS = ['circle', 'triangle', 'square', 'diamond', 'star', 'cross'] as const;
