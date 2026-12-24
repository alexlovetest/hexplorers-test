// Global mute that remembers the player's volume settings.

import { sfx } from './sfx';
import { useUI } from '../game/store';

export function isMuted() {
  return useUI.getState().muted;
}

/** Apply the current settings (or silence) to the audio buses. */
export function applyVolume() {
  const s = useUI.getState().settings;
  // Ambience is grouped with music ("Music and ambience" in Settings), slightly tucked so waves and melody share the bed.
  if (isMuted()) sfx.setVolume(0, 0, 0);
  else sfx.setVolume(s.sound, s.music * 0.85, s.music);
}

export function setMuted(m: boolean) {
  useUI.getState().set({ muted: m });
  applyVolume();
  if (!m && useUI.getState().settings.sound > 0) {
    sfx.unlock();
    sfx.play('click', { volume: 0.6 });
  }
}
