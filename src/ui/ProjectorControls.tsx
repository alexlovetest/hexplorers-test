import { useEffect, useState, type ReactNode } from 'react';
import { endPresentationFullscreen, keepScreenAwake, togglePresentationFullscreen, watchPresentationActivity } from '../app/presentation';
import { useUI, showError } from '../game/store';
import { useT } from '../i18n';
import { useOnline } from '../online/store';
import { LineIcon } from './LineIcons';
import '../styles/projector.css';

/** The screen stays awake across the harbour and game, including a reconnect. */
export function ProjectorScreen() {
  const closed = useOnline((s) => s.link === 'closed');
  useEffect(() => closed ? undefined : keepScreenAwake(document, navigator.wakeLock), [closed]);
  useEffect(() => () => endPresentationFullscreen(document), []);
  return null;
}

export function ProjectorControls({ children }: { children?: ReactNode }) {
  const tr = useT();
  const [visible, setVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(() => typeof document !== 'undefined' && document.fullscreenElement === document.documentElement);
  const supported = fullscreen || (typeof document !== 'undefined' && document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function');
  useEffect(() => watchPresentationActivity(window, setVisible), []);
  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === document.documentElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  const fullscreenLabel = tr(fullscreen ? 'Exit full screen' : 'Full screen');
  return (
    <div className="toolbar parchment projector-controls" data-idle={visible ? undefined : ''} role="group" aria-label={tr('Presentation controls')}>
      {children}
      <button type="button" className="icon-btn tip" disabled={!supported} aria-pressed={fullscreen} aria-label={fullscreenLabel} data-tip={supported ? fullscreenLabel : tr('Full screen is unavailable here.')}
        onClick={() => void togglePresentationFullscreen(document).catch(() => showError('Full screen is unavailable here.'))}>
        <LineIcon name={fullscreen ? 'exitFullscreen' : 'fullscreen'} size={20} />
      </button>
      <button type="button" className="icon-btn tip" aria-label={tr('Settings')} data-tip={tr('Settings')} onClick={() => useUI.getState().set({ modal: 'settings' })}>
        <LineIcon name="gear" size={20} />
      </button>
    </div>
  );
}
