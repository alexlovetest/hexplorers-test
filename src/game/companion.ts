import { canAfford, legalActions, type Action, type GameState, type PlayerId } from '../engine';
import { mySeat, useOnline } from '../online/store';
import type { RemoteHost } from '../online/remoteHost';
import { BUILD_ACTION, buildSpots, placementAction, requiredBoardInteraction, type BuildKind } from './commands';
import { interactionSpots, showError, useUI, type Interaction, type UIStore } from './store';

const SPATIAL_PHASES = new Set<GameState['phase']>(['setupSettlement', 'setupRoad', 'moveRobber', 'roadBuilding']);
const ACTIONS = new Set<Action['type']>([
  'rollDice', 'endTurn', 'buyDevCard', 'bankTrade', 'offerTrade', 'respondTrade',
  'counterTrade', 'acceptTrade', 'cancelTrade', 'discard', 'steal', 'playInvention', 'playMonopoly',
  'playKnight', 'playRoadBuilding', 'placeSetupSettlement', 'placeSetupRoad', 'moveRobber',
  'buildRoad', 'buildSettlement', 'buildCity', 'placeFreeRoad', 'skipFreeRoads',
]);

export function companionNeedsBoard(view: GameState, me: PlayerId) {
  return view.currentPlayer === me && !view.pending.length && SPATIAL_PHASES.has(view.phase);
}

export function companionModal(view: GameState, me: PlayerId, current: UIStore['modal']): UIStore['modal'] {
  if (view.phase === 'discard' && view.pendingDiscards[me] !== undefined) return 'discard';
  if (view.phase === 'steal' && view.currentPlayer === me) return 'steal';
  if (view.phase === 'gameOver') return 'gameover';
  if (companionNeedsBoard(view, me)) return null;
  if (current === 'discard' || current === 'steal') return null;
  if (current === 'counter') {
    const offer = view.trade;
    if (!offer || offer.proposer === me || (offer.to.length && !offer.to.includes(me)) ||
      offer.responses[me] !== undefined || offer.counters[me] !== undefined) return null;
  }
  if (current === 'trade' || current === 'bank' || current === 'invention' || current === 'monopoly') {
    if (view.currentPlayer !== me) return null;
    if (view.phase !== 'main' && !(view.phase === 'roll' && (current === 'invention' || current === 'monopoly'))) return null;
  }
  return current;
}

const IDLE: Interaction = { kind: 'idle' };

function optionalKind(it: Interaction): BuildKind | null {
  if (it.kind === 'settlement' || it.kind === 'city') return it.kind;
  return it.kind === 'road' && !it.free ? 'road' : null;
}

function optionalBuild(view: GameState, me: PlayerId, kind: BuildKind): Interaction | null {
  if (view.phase !== 'main' || view.currentPlayer !== me || view.pending.length || !canAfford(view, me, kind)) return null;
  const spots = buildSpots(view, me, kind);
  return spots.length ? { kind, spots } : null;
}

export function companionCanSkipRoads(view: GameState, me: PlayerId) {
  return view.phase === 'roadBuilding' && legalActions(view, me).some((action) => action.type === 'skipFreeRoads');
}

/** Presents only this seat’s filtered state. The panel acknowledges it after React commits. */
export class CompanionPresentation {
  private readonly unsubscribe: () => void;
  private pendingIntent: number | null = null;

  constructor(readonly host: RemoteHost, private readonly me: PlayerId) {
    host.onError = showError;
    host.onIntentInterrupted = (intent, error) => {
      if (intent !== this.pendingIntent) return;
      this.pendingIntent = null;
      const ui = useUI.getState();
      ui.set({ busy: false, boardFocus: null, modal: companionModal(host.state, me, ui.modal) });
      if (error) showError(error);
    };
    useUI.getState().set({
      screen: 'companion', me, view: host.state, paused: !!useOnline.getState().room?.pause?.on, log: [], busy: false,
      modal: companionModal(host.state, me, null), error: null, boardFocus: null,
      interaction: requiredBoardInteraction(host.state, me) ?? IDLE,
    });
    this.unsubscribe = host.subscribe(({ state: view, actor, action, intent, jump }) => {
      const ui = useUI.getState();
      const accepted = intent !== undefined && intent === this.pendingIntent;
      if (accepted || jump) this.pendingIntent = null;
      const newTurn = view.turn !== ui.view?.turn || view.currentPlayer !== ui.view.currentPlayer;
      const resetModal = jump || (ui.modal === 'counter' && view.trade?.id !== ui.view?.trade?.id);
      const optional = !newTurn && !accepted ? optionalKind(ui.interaction) : null;
      const built = optional !== null && actor === me && action?.type === BUILD_ACTION[optional];
      const build = optional && !built ? optionalBuild(view, me, optional) : null;
      const interaction = host.spectator ? IDLE : requiredBoardInteraction(view, me) ?? build ?? IDLE;
      const spots = interactionSpots(interaction);
      const focus = ui.boardFocus;
      ui.set({
        view,
        modal: companionModal(view, me, resetModal ? null : ui.modal),
        interaction,
        busy: this.pendingIntent !== null,
        boardFocus: !accepted && !jump && !newTurn && interaction.kind === ui.interaction.kind &&
          focus && focus.kind === spots?.kind && spots.ids.includes(focus.id) ? focus : null,
        ...(jump || newTurn || view.phase !== ui.view?.phase ? { endArmed: false } : {}),
      });
    });
  }

  presented(view: GameState) {
    if (this.host.state === view) this.host.presented();
  }

  private blocked(): string | null {
    const online = useOnline.getState();
    if (this.host.spectator) return 'You are watching this game.';
    if (mySeat(online)?.away) return 'Take the helm';
    if (online.resyncing || online.link !== 'open' || !this.host.readyToSubmit) return 'Wait for the latest table update.';
    if (this.host.paused) return 'Clock paused';
    if (this.pendingIntent !== null || this.host.sending) return 'One moment: your last move is still on its way';
    return null;
  }

  beginBuild(kind: BuildKind) {
    const error = this.blocked();
    if (error) return showError(error);
    const interaction = optionalBuild(this.host.state, this.me, kind);
    if (interaction) useUI.getState().set({ interaction, boardFocus: null, hoveredCost: null, error: null });
  }

  cancelBuild() {
    const ui = useUI.getState();
    if (this.pendingIntent !== null || !optionalKind(ui.interaction)) return;
    ui.set({ interaction: IDLE, boardFocus: null });
  }

  select(kind: NonNullable<UIStore['boardFocus']>['kind'], id: number) {
    if (this.blocked()) return;
    const ui = useUI.getState();
    const spots = interactionSpots(ui.interaction);
    if (spots?.kind === kind && spots.ids.includes(id)) ui.set({ boardFocus: { kind, id }, error: null });
  }

  confirmPlacement() {
    const { interaction, boardFocus } = useUI.getState();
    const spots = interactionSpots(interaction);
    if (!boardFocus || spots?.kind !== boardFocus.kind || !spots.ids.includes(boardFocus.id)) return;
    const action = placementAction(interaction, boardFocus.id);
    if (action) this.act(action);
  }

  act(action: Action): string | null {
    let error = this.blocked();
    if (!error && !ACTIONS.has(action.type)) error = 'This action is unavailable in Companion.';
    if (!error) {
      const result = this.host.submit(this.me, action);
      if (!result.ok) {
        error = result.error;
        useUI.getState().set({ boardFocus: null });
      } else {
        this.pendingIntent = this.host.pendingIntent;
        useUI.getState().set({ busy: this.pendingIntent !== null, error: null });
      }
    }
    if (error) showError(error);
    return error;
  }

  reconnect() {
    // The old socket may have delivered an ack before its record reached the panel.
    this.pendingIntent = null;
    useUI.getState().set({
      busy: false, boardFocus: null, endArmed: false,
      modal: companionModal(this.host.state, this.me, null),
    });
  }

  dispose() {
    this.unsubscribe();
    this.host.onError = null;
    this.host.onIntentInterrupted = null;
  }
}
