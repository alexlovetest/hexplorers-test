import { useLayoutEffect, useRef } from 'react';
import { session } from '../app/session';
import { setPlayerInterface } from '../app/playerInterface';
import { Icon } from './Cards';
import { projectorStatus } from '../game/projector';
import { useUI } from '../game/store';
import { useT } from '../i18n';
import { mySeat, useOnline } from '../online/store';
import { AvatarFace } from './Avatar';
import { CompactActions, HandChips } from './Compact';
import { CompanionMap } from './CompanionMap';
import { ErrorBar, PausedPill } from './Hud';
import { LineIcon } from './LineIcons';
import { IncomingOffer, Modals, OutgoingOffer, askLeave } from './Modals';
import { ChipClock } from './Presence';
import { LinkPill } from './online/Overlays';
import { localizeReason } from './why';
import '../styles/companion.css';

export default function Companion() {
  const tr = useT();
  const view = useUI((s) => s.view);
  const me = useUI((s) => s.me);
  const modal = useUI((s) => s.modal);
  const interaction = useUI((s) => s.interaction);
  const error = useUI((s) => s.error);
  const code = useOnline((s) => s.code);
  const room = useOnline((s) => s.room);
  const clockPaused = useOnline((s) => !!s.timers?.paused);
  const seat = useOnline(mySeat);
  const link = useOnline((s) => s.link);
  const status = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const mapWasOpen = useRef(false);
  const readOnly = !!seat?.conceded;
  const controlsBlocked = readOnly || !!seat?.away || link !== 'open';
  const mapOpen = !!view && !readOnly && !seat?.away && !room?.pause?.on && modal === null && interaction.kind !== 'idle';
  const mapBlocked = controlsBlocked || session.room?.resyncing ? 'Wait for the latest table update.' : clockPaused ? 'Clock paused' : null;
  useLayoutEffect(() => {
    if (view) session.companion?.presented(view);
  }, [view]);
  useLayoutEffect(() => {
    if (mapWasOpen.current && !mapOpen) {
      const button = opener.current;
      if (modal === null) {
        const canFocus = button?.isConnected && !button.disabled && !button.closest('[inert]') && button.getAttribute('aria-disabled') !== 'true';
        (canFocus ? button : status.current)?.focus({ preventScroll: true });
      }
      opener.current = null;
    }
    mapWasOpen.current = mapOpen;
  }, [mapOpen, modal]);
  if (!view) return null;
  const { stage, player, phase: phaseLabel } = projectorStatus(view, room?.phase);
  const mine = view.players[me];
  const openFull = () => {
    setPlayerInterface('full');
    location.reload();
  };
  return (
    <div className="companion-screen">
      <main className="companion-panel" inert={modal !== null || mapOpen} onClickCapture={(event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
        if (button) opener.current = button;
      }}>
        <header className="companion-header">
          <div>
            <span className="companion-brand">Hexplorers</span>
            <h1>{tr('Companion')}</h1>
          </div>
          <span className="companion-code">{code}</span>
          <button type="button" className="btn ghost" onClick={() => askLeave('leave')}>
            <LineIcon name="back" size={16} />{tr('Leave')}
          </button>
        </header>
        <section className="companion-status parchment" aria-label={tr('Turn and phase')}>
          <div className="companion-turn" role="status" ref={status} tabIndex={-1}>
            <span>{tr.text(stage)}</span>
            <strong>{player?.id === me ? tr('Your turn') : player ? tr.format('activePlayer', { player: player.name }) : tr(phaseLabel)}</strong>
            {player && <span>{tr(phaseLabel)}</span>}
          </div>
          {player && <ChipClock player={player.id} />}
          {view.dice && <span className="companion-dice"><Icon name="dice" size={17} />{view.dice.join(' + ')}</span>}
          <LinkPill inline />
          <PausedPill />
        </section>
        {seat?.away && !readOnly && (
          <button className="btn gold" disabled={link !== 'open'} onClick={() => session.room?.back()}>{tr('Take the helm')}</button>
        )}
        {!readOnly && (
          <>
            <section className="companion-hand parchment">
              <div className="companion-section-head">
                <h2>{tr('Your hand')}</h2>
                <span className="companion-name">
                  <AvatarFace name={mine.name} color={mine.color} code={session.avatars[me] ?? -1} />
                  {mine.name}
                </span>
              </div>
              <HandChips />
            </section>
            <section className="companion-actions parchment" inert={controlsBlocked}>
              <h2>{tr('Actions and costs')}</h2>
              <CompactActions companion />
            </section>
            <div className="companion-offers" inert={controlsBlocked}>
              <IncomingOffer />
              <OutgoingOffer />
            </div>
          </>
        )}
        <button type="button" className="btn ghost companion-full" onClick={openFull}>{tr('Reopen in Full')}</button>
      </main>
      {mapOpen ? (
        <CompanionMap view={view} me={me} interaction={interaction} blocked={mapBlocked} />
      ) : (
        <>
          <div className="sr-only" role="alert">{error && localizeReason(error, tr.language)}</div>
          <ErrorBar />
        </>
      )}
      <Modals />
    </div>
  );
}
