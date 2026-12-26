import { sfx } from '../audio/sfx';
import { setPlayerInterface, usePlayerInterface } from '../app/playerInterface';
import { useT } from '../i18n';
import '../styles/companion.css';

export function PlayerInterfaceSelector({ expansions = false }: { expansions?: boolean }) {
  const tr = useT();
  const mode = usePlayerInterface((s) => s.mode);
  return (
    <div className="player-interface">
      <div className="field-label">{tr('Player interface')}</div>
      <div className="seg" role="group" aria-label={tr('Player interface')}>
        {(['full', 'companion'] as const).map((choice) => (
          <button key={choice} type="button" className={mode === choice ? 'on' : ''} aria-pressed={mode === choice} onClick={() => {
            sfx.play('click');
            setPlayerInterface(choice);
          }}>
            {tr(choice === 'full' ? 'Full' : 'Companion')}
          </button>
        ))}
      </div>
      <p>{tr(expansions
        ? 'This game uses expansions and opens in Full.'
        : 'Companion preview for the base game. Board actions require Full.')}</p>
    </div>
  );
}
