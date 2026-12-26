import { useLayoutEffect } from 'react';
import { session } from '../app/session';
import { setPlayerInterface } from '../app/playerInterface';
import { companionNeedsBoard } from '../game/companion';
import { Icon } from './Cards';
import { projectorStatus } from '../game/projector';
import { useUI } from '../game/store';
import { useT } from '../i18n';
import { mySeat, useOnline } from '../online/store';
import { AvatarFace } from './Avatar';
import { CompactActions, HandChips } from './Compact';
import { ErrorBar, PausedPill } from './Hud';
import { LineIcon } from './LineIcons';
import { IncomingOffer, Modals, OutgoingOffer, askLeave } from './Modals';
import { ChipClock } from './Presence';
import { LinkPill } from './online/Overlays';
import '../styles/companion.css';

export default function Companion() {
  const tr = useT();
  const view = useUI((s) => s.view);
  const me = useUI((s) => s.me);
  const modal = useUI((s) => s.modal);
  const code = useOnline((s) => s.code);
  const phase = useOnline((s) => s.room?.phase);
  const seat = useOnline(mySeat);
  const link = useOnline((s) => s.link);
  useLayoutEffect(() => {
    if (view) session.companion?.presented(view);
  }, [view]);
  if (!view) return null;
  const { stage, player, phase: phaseLabel } = projectorStatus(view, phase);
  const mine = view.players[me];
  const needsBoard = companionNeedsBoard(view, me);
  const readOnly = !!seat?.conceded;
  const controlsBlocked = readOnly || !!seat?.away || link !== 'open';
  const openFull = () => {
    setPlayerInterface('full');
    location.reload();
  };
  return (
    <div className="companion-screen">
      <main className="companion-panel" inert={modal !== null}>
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
          <div className="companion-turn" role="status">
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
        <section className="companion-notice" aria-label={tr('Companion preview')}>
          <p>{tr(needsBoard ? 'Your next move needs the board. Reopen the room in Full to continue.' : 'Companion preview for the base game. Board actions require Full.')}</p>
          <button type="button" className={`btn ${needsBoard ? 'gold' : 'ghost'}`} onClick={openFull}>{tr('Reopen in Full')}</button>
        </section>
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
        <ErrorBar />
      </main>
      <Modals />
    </div>
  );
}
