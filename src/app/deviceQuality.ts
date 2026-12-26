// The quality preset a device starts on while Settings say Auto.
//
// Most of a first visit's loading time is the GPU compiling a shader for every variant the
// preset draws (before the browser has cached them), and High, whose AO prepass, sea mirror and
// lamp lighting need three times the variants of Low or Medium, takes about three times as long.
// So Auto starts capable devices on Medium and phones and weak or
// software-rendered devices on Low; Settings can pick another, and Auto never changes it by itself.

import type { Quality } from '../render/core/stage';
import { preferenceKey } from './presentationStorage';

const PRESETS: readonly Quality[] = ['low', 'medium', 'high', 'ultra'];

/** What Auto settled on for this device before (a step down the player accepted, or an accepted High). */
export function rememberedQuality(): Quality | null {
  try {
    const key = preferenceKey('autoQuality');
    const asks = preferenceKey('autoQualityAsks');
    // A Low or Medium kept without the ASKS mark was a step down Auto took by itself, which could
    // misread a game's start (its shaders building, the island rising) as a slow device: it's let
    // go of, once, and the device's own pick stands again. (An accepted High stays.)
    if (!localStorage.getItem(asks)) {
      localStorage.setItem(asks, '1');
      const was = localStorage.getItem(key);
      if (was === 'low' || was === 'medium') localStorage.removeItem(key);
    }
    const v = localStorage.getItem(key) as Quality | null;
    return v && PRESETS.includes(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberQuality(q: Quality) {
  try {
    localStorage.setItem(preferenceKey('autoQuality'), q);
  } catch {
    /* storage unavailable */
  }
}

/** How much of the pixel floor Auto kept for this device (see Stage.floorScale), if it lowered it. */
export function rememberedFloor(): number | null {
  try {
    const v = Number(localStorage.getItem(preferenceKey('pixelFloor')) ?? NaN);
    return v >= 0 && v <= 1 ? v : null;
  } catch {
    return null;
  }
}

export function rememberFloor(k: number) {
  try {
    localStorage.setItem(preferenceKey('pixelFloor'), String(k));
  } catch {
    /* storage unavailable */
  }
}

/** A starting preset from what the browser reports about the device. */
export async function deviceQuality(): Promise<Quality> {
  return (await import('../render/core/gpuProbe')).detectDeviceQuality();
}

/** The next preset down, or null at the bottom. */
export function stepDown(q: Quality): Quality | null {
  const i = PRESETS.indexOf(q);
  return i > 0 ? PRESETS[i - 1] : null;
}
