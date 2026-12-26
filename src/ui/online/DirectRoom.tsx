import { useEffect } from 'react';
import { session } from '../../app/session';
import { applyDisplaySettings } from '../../app/display';
import { useUI } from '../../game/store';
import Harbour from './Harbour';

export default function DirectRoom() {
  const screen = useUI((s) => s.screen);
  const ready = useUI((s) => s.worldReady);
  useEffect(() => applyDisplaySettings(useUI.getState().settings), []);
  useEffect(() => {
    // A direct link initially enters the harbour. After leaving, restore the regular title.
    if (ready && screen === 'title') void session.ensureGraphics?.().catch(() => {});
  }, [ready, screen]);
  return ready && screen === 'harbour' ? <div className="companion-harbour"><Harbour /></div> : null;
}
