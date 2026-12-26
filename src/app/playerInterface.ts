import { create } from 'zustand';
import { linkFrom } from '../online/links';

export type PlayerInterface = 'full' | 'companion';

const KEY = 'exploratory.playerInterface';

function savedInterface(): PlayerInterface {
  try {
    if (localStorage.getItem(KEY) === 'companion') return 'companion';
  } catch {
    // The choice still applies for this page when storage is unavailable.
  }
  return 'full';
}

export const usePlayerInterface = create<{ mode: PlayerInterface }>(() => ({ mode: savedInterface() }));

export function setPlayerInterface(mode: PlayerInterface) {
  usePlayerInterface.setState({ mode });
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // Storage unavailable.
  }
}

export function directCompanionRoom(loc: Pick<Location, 'pathname' | 'search' | 'hash'>, mode: PlayerInterface) {
  const params = new URLSearchParams(loc.search);
  if (mode !== 'companion' || params.has('autostart') || params.has('watch')) return null;
  try {
    const room = linkFrom(loc);
    return room && !room.watch ? room : null;
  } catch {
    return null;
  }
}
