import type { Action, GameState, PlayerId } from '../engine';
import { useOnline } from '../online/store';
import type { RemoteHost } from '../online/remoteHost';
import { showError, useUI, type UIStore } from './store';

export const COMPANION_MAP_REQUIRED = 'This action needs the board in Full.';

const SPATIAL_PHASES = new Set<GameState['phase']>(['setupSettlement', 'setupRoad', 'moveRobber', 'roadBuilding']);
const PANEL_ACTIONS = new Set<Action['type']>([
  'rollDice', 'endTurn', 'buyDevCard', 'bankTrade', 'offerTrade', 'respondTrade',
  'counterTrade', 'acceptTrade', 'cancelTrade', 'discard', 'steal', 'playInvention', 'playMonopoly',
]);

export function companionNeedsBoard(view: GameState, me: PlayerId) {
  return view.currentPlayer === me && SPATIAL_PHASES.has(view.phase);
}

export function companionModal(view: GameState, me: PlayerId, current: UIStore['modal']): UIStore['modal'] {
  if (view.phase === 'discard' && view.pendingDiscards[me] !== undefined) return 'discard';
  if (view.phase === 'steal' && view.currentPlayer === me) return 'steal';
  if (view.phase === 'gameOver') return 'gameover';
  if (current === 'discard' || current === 'steal') return null;
  if (current === 'counter' && (!view.trade || view.trade.proposer === me)) return null;
  if (current === 'trade' || current === 'bank' || current === 'invention' || current === 'monopoly') {
    if (view.currentPlayer !== me) return null;
    if (view.phase !== 'main' && !(view.phase === 'roll' && (current === 'invention' || current === 'monopoly'))) return null;
  }
  return current;
}

/** Presents only this seat’s filtered state. The panel acknowledges it after React commits. */
export class CompanionPresentation {
  private readonly unsubscribe: () => void;

  constructor(readonly host: RemoteHost, private readonly me: PlayerId) {
    host.onError = showError;
    const update = (view: GameState, reset = false) => {
      const ui = useUI.getState();
      const modal = companionModal(view, me, reset ? null : ui.modal);
      ui.set({
        view,
        modal,
        ...(reset || view.turn !== ui.view?.turn || view.phase !== ui.view.phase ? { endArmed: false } : {}),
      });
    };
    useUI.getState().set({
      screen: 'companion', me, view: host.state, paused: host.paused, log: [], busy: false,
      modal: companionModal(host.state, me, null), error: null,
    });
    this.unsubscribe = host.subscribe(({ state, jump }) => update(state, jump));
  }

  presented(view: GameState) {
    if (this.host.state === view) this.host.presented();
  }

  act(action: Action, resyncing = false): string | null {
    let error: string | null = null;
    if (this.host.spectator) error = 'You are watching this game.';
    else if (!PANEL_ACTIONS.has(action.type)) error = COMPANION_MAP_REQUIRED;
    else if (resyncing || useOnline.getState().link !== 'open' || !this.host.readyToSubmit) error = 'Wait for the latest table update.';
    else if (this.host.paused) error = 'Clock paused';
    else {
      const result = this.host.submit(this.me, action);
      if (!result.ok) error = result.error;
    }
    if (error) showError(error);
    return error;
  }

  dispose() {
    this.unsubscribe();
    this.host.onError = null;
  }
}
