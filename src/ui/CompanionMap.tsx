import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clampCam, FIT_CAM, MAX_ZOOM, sameCam, zoomAbout, type FlatCam } from '../app/flatZoom';
import { fitScale } from '../app/freeRect';
import { session } from '../app/session';
import { isLand, type Board, type GameState, type PlayerId } from '../engine';
import { companionCanSkipRoads } from '../game/companion';
import { TERRAIN_NAMES } from '../game/names';
import { interactionSpots, useUI, type Interaction } from '../game/store';
import { useT } from '../i18n';
import { FlatMap, type MapGestures, type MapLayout } from './FlatMap';
import { harbourSpots } from './flatArt';
import { ErrorBar } from './Hud';
import { LineIcon } from './LineIcons';
import { localizeReason } from './why';

function mapBounds(board: Board) {
  const land = board.hexes.filter((hex) => isLand(hex.terrain)).flatMap((hex) => hex.vertices.map((id) => board.vertices[id]));
  const points = [...land, ...harbourSpots(board, [])];
  const left = Math.min(...points.map((point) => point.x));
  const right = Math.max(...points.map((point) => point.x));
  const top = Math.min(...points.map((point) => point.z));
  const bottom = Math.max(...points.map((point) => point.z));
  return { x: (left + right) / 2, z: (top + bottom) / 2, w: right - left, d: bottom - top };
}

function stepText(view: GameState, it: Interaction, tr: ReturnType<typeof useT>) {
  switch (it.kind) {
    case 'setupSettlement': return tr(view.setupRound === 1 ? 'Place your first house' : 'Place your second house — it collects starting resources');
    case 'setupRoad': return tr('Place a road next to your new house');
    case 'robber': return tr('Move the robber to any other hex');
    case 'road': return it.free ? tr.format('freeRoads', { count: view.freeRoadsLeft }) : tr('Choose where to build a road');
    case 'settlement': return tr('Choose where to build a house');
    case 'city': return tr('Choose where to upgrade a house');
    default: return '';
  }
}

function targetName(board: Board, kind: 'edge' | 'vertex' | 'hex', id: number, tr: ReturnType<typeof useT>) {
  const ids = kind === 'hex' ? [id] : kind === 'edge' ? board.edges[id].hexes : board.vertices[id].hexes;
  const tiles = ids.map((hex) => {
    const tile = board.hexes[hex];
    const terrain = tr.copy(TERRAIN_NAMES[tile.terrain]);
    return tile.numbers.length ? `${terrain} ${tile.numbers.join(', ')}` : terrain;
  }).join(' · ');
  return tr.format(kind === 'hex' ? 'mapHex' : kind === 'edge' ? 'mapEdge' : 'mapVertex', { number: id + 1, tiles });
}

export function CompanionMap({ view, me, interaction, blocked }: { view: GameState; me: PlayerId; interaction: Interaction; blocked: 'Wait for the latest table update.' | 'Clock paused' | null }) {
  const tr = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const title = useId();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [camera, setCamera] = useState(FIT_CAM);
  const cam = useRef(FIT_CAM);
  const focus = useUI((s) => s.boardFocus);
  const busy = useUI((s) => s.busy);
  const error = useUI((s) => s.error);
  const bounds = useMemo(() => mapBounds(view.board), [view.board]);
  const changeCamera = useCallback((next: FlatCam) => {
    const clamped = clampCam(next, bounds);
    if (sameCam(cam.current, clamped)) return;
    cam.current = clamped;
    setCamera(clamped);
  }, [bounds]);

  const gestures = useMemo<MapGestures>(() => ({
    now: () => cam.current,
    view: () => {
      const rect = viewport.current?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return null;
      const k0 = fitScale({ x: 0, y: 0, w: rect.width, h: rect.height }, bounds.w, bounds.d, 24);
      return { centre: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, k0: Math.max(0.001, k0) };
    },
    zoomable: () => true,
    preview: changeCamera,
    settle: () => {},
    fit: () => changeCamera(FIT_CAM),
    canPan: (button) => button === 0 || button === 1,
  }), [bounds, changeCamera]);

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const step = stepText(view, interaction, tr);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useLayoutEffect(() => {
    const el = viewport.current!;
    const measure = () => {
      const { width: w, height: h } = el.getBoundingClientRect();
      setSize((before) => before.w === w && before.h === h ? before : { w, h });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const area = { x: 0, y: 0, ...size };
  const k0 = Math.max(0.001, fitScale(area, bounds.w, bounds.d, 24));
  const layout: MapLayout = {
    cx: size.w / 2, cy: size.h / 2, k: k0 * camera.zoom, wx: bounds.x + camera.x, wz: bounds.z + camera.z,
    free: area, safe: area,
  };
  const zoom = (factor: number) => {
    const at = gestures.view();
    if (at) changeCamera(zoomAbout(cam.current, factor, at.centre.x, at.centre.y, at.centre, at.k0));
  };
  const spots = interactionSpots(interaction);
  const selected = focus && focus.kind === spots?.kind && spots.ids.includes(focus.id) ? focus : null;
  const optional = interaction.kind === 'city' || interaction.kind === 'settlement' || (interaction.kind === 'road' && !interaction.free);
  const canSkip = companionCanSkipRoads(view, me);
  const select = (kind: NonNullable<typeof spots>['kind'], id: number) => {
    if (!blocked && !busy) session.companion?.select(kind, id, session.room?.resyncing);
  };
  const cancel = () => {
    if (optional && !busy) session.companion?.cancelBuild();
  };

  return (
    <dialog ref={dialog} className="companion-map" aria-labelledby={title} onCancel={(e) => { e.preventDefault(); cancel(); }}>
      <header className="companion-map-header">
        <h2 id={title} ref={heading} tabIndex={-1}>{step}</h2>
        {optional && <button type="button" className="btn ghost" disabled={busy} onClick={cancel}>{tr('Cancel')}</button>}
      </header>
      <div className="companion-map-viewport" ref={viewport}>
        {size.w > 0 && size.h > 0 && (
          <FlatMap view={view} layout={layout} gestures={gestures} interaction={interaction} me={me} focus={selected} spotInput={{ press: select }} />
        )}
        <div className="companion-map-zoom" role="group" aria-label={tr('Map zoom')}>
          <button type="button" className="btn ghost" aria-label={tr('Zoom in')} disabled={camera.zoom >= MAX_ZOOM} onClick={() => zoom(1.25)}><LineIcon name="plus" /></button>
          <button type="button" className="btn ghost" aria-label={tr('Zoom out')} disabled={camera.zoom <= 1} onClick={() => zoom(0.8)}><LineIcon name="minus" /></button>
          <button type="button" className="btn ghost" aria-label={tr('Fit map')} onClick={gestures.fit}><LineIcon name="refresh" /></button>
        </div>
      </div>
      <footer className="companion-map-actions">
        {!!spots?.ids.length && (
          <div className="companion-map-targets" role="group" aria-label={tr('Legal destinations')}>
            {spots.ids.map((id) => (
              <button key={`${spots.kind}:${id}`} type="button" className="btn ghost"
                disabled={!!blocked || busy} aria-pressed={selected?.id === id} onClick={() => select(spots.kind, id)}>
                {targetName(view.board, spots.kind, id, tr)}
              </button>
            ))}
          </div>
        )}
        <div className="companion-map-confirm">
          <div role="status">
            {busy ? tr('Waiting for the table to confirm…')
              : blocked ? tr(blocked)
                : selected ? targetName(view.board, selected.kind, selected.id, tr)
                  : canSkip ? tr('No free road can be placed.') : tr('Choose a marked destination.')}
          </div>
          {canSkip ? (
            <button type="button" className="btn gold" disabled={!!blocked || busy} onClick={() => session.act({ type: 'skipFreeRoads' })}>{tr('Continue without a road')}</button>
          ) : (
            <button type="button" className="btn gold" disabled={!selected || !!blocked || busy} onClick={() => session.companion?.confirmPlacement(session.room?.resyncing)}>{tr('Confirm placement')}</button>
          )}
        </div>
      </footer>
      <div className="sr-only" role="alert">{error && localizeReason(error, tr.language)}</div>
      <ErrorBar />
    </dialog>
  );
}
