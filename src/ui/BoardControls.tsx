import { useT } from '../i18n';
import { session } from '../app/session';
import { resetCurrentView, zoomFlatBy } from '../app/viewMode';
import { sfx } from '../audio/sfx';
import { bindHint } from '../game/bindings';
import { useUI } from '../game/store';
import { ViewToggle } from './FlatBoard';
import { ExitIcon, MuteButton } from './Hud';
import { Filled, LineIcon } from './LineIcons';
import { ProjectorControls } from './ProjectorControls';

export function ProjectorBoardControls() {
  const tr = useT();
  const flat = useUI((s) => s.viewMode === '2d');
  const introducing = useUI((s) => s.introducing);
  const zoom = (factor: number) => flat ? zoomFlatBy(factor) : session.world?.rig.adjustView({ zoom: 1 / factor });
  return (
    <ProjectorControls>
      <div className="projector-camera" inert={introducing}>
        <ViewToggle projector />
        <ResetViewButton />
        <button type="button" className="icon-btn tip" aria-label={tr('Zoom in')} data-tip={tr('Zoom in')} onClick={() => zoom(1.25)}>
          <LineIcon name="plus" size={18} />
        </button>
        <button type="button" className="icon-btn tip" aria-label={tr('Zoom out')} data-tip={tr('Zoom out')} onClick={() => zoom(1 / 1.25)}>
          <LineIcon name="minus" size={18} />
        </button>
        <button type="button" className="icon-btn tip" aria-label={tr('Rotate left')} data-tip={tr('Rotate left')} disabled={flat} onClick={() => session.world?.rig.adjustView({ yaw: Math.PI / 8 })}>
          <LineIcon name="undo" size={18} />
        </button>
        <button type="button" className="icon-btn tip" aria-label={tr('Rotate right')} data-tip={tr('Rotate right')} disabled={flat} onClick={() => session.world?.rig.adjustView({ yaw: -Math.PI / 8 })}>
          <LineIcon name="refresh" size={18} />
        </button>
      </div>
      <MuteButton />
      <button type="button" className="icon-btn tip" aria-label={tr('Leave projector mode')} data-tip={tr('Leave projector mode')} onClick={() => useUI.getState().set({ modal: 'menu' })}>
        <ExitIcon />
      </button>
    </ProjectorControls>
  );
}

/** Fits the 2D flat map or flies the 3D camera home; dim at home, lit once wandered. */
export function ResetViewButton() {
  const tr = useT();
  const off = useUI((s) => s.cameraOffHome);
  const binds = useUI((s) => s.settings.keys);
  const key = bindHint('home', binds);
  return (
    <button className={`icon-btn tip reset-view${off ? ' away' : ''}`} data-tip={key ? `${tr('Reset view')} (${key})` : tr("Reset view")} onClick={() => (sfx.play('click', { volume: 0.6 }), resetCurrentView())} aria-label={tr("Reset view")}>
      <Filled name="focus">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      </Filled>
    </button>
  );
}
