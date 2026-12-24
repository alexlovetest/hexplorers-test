import { isPairedTurn, type GameState, type Phase } from '../engine';
import type { WireEvent } from '../engine/visibility';
import type { RoomPhase } from '../net/protocol';
import { copyLabel, message, type DisplayText } from '../i18n';
import type { CopyKey } from '../i18n/copy';

const PHASE: Record<Phase, CopyKey> = {
  setupSettlement: 'Initial settlement',
  setupRoad: 'Initial route',
  roll: 'Dice roll',
  discard: 'Discarding',
  moveRobber: 'Moving the robber',
  steal: 'Stealing a card',
  main: 'Building and trading',
  roadBuilding: 'Building free routes',
  endOfTurn: 'End of turn',
  gameOver: 'Game finished',
};

/** The public phase is enough to describe play without inspecting pending decisions. */
export function projectorStatus(view: GameState, room?: RoomPhase) {
  const ended = room === 'abandoned' || view.phase === 'gameOver';
  const phase = room === 'abandoned' ? 'Game abandoned' : view.phase === 'main' && isPairedTurn(view) ? 'Paired build' : PHASE[view.phase];
  const stage = view.turn > 0 ? message('turn', { turn: view.turn }) : message('setupRound', { round: view.setupRound });
  return { phase, stage, player: ended ? null : view.players[view.currentPlayer] };
}

/** A snapshot may have a public roll even when this projector did not see the throw. */
export function projectorSnapshotRoll(view: GameState | null) {
  return view?.dice ? { dice: view.dice, player: view.currentPlayer } : null;
}

const PLAYER_EVENTS: Partial<Record<WireEvent['type'], CopyKey>> = {
  'sea/shipBuilt': 'built a ship',
  'sea/shipMoved': 'moved a ship',
  'sea/corsairMoved': 'moved the corsair',
  'sea/firstLanding': 'made a first landing',
  'sea/hexRevealed': 'revealed a tile in the fog',
  'guilds/played': 'played a venture',
  'guilds/seat': 'claimed a guild seat',
  'garrisons/wall': 'built a town wall',
  'rivers/bridgeBuilt': 'built a bridge',
  'almanac/drawn': 'drew an Almanac card',
  'fisheries/bootDrawn': 'drew the old boot',
};

/** Highlights for the public log. Use only the event kind and, when public, its actor. */
export function projectorModuleLine(event: WireEvent, view: GameState): { player: number | null; text: DisplayText } | undefined {
  const action = PLAYER_EVENTS[event.type];
  if (action && 'player' in event && typeof event.player === 'number') {
    return { player: event.player, text: message('projectorPlayerEvent', { player: view.players[event.player].name, action: copyLabel(action) }) };
  }
  switch (event.type) {
    case 'fleet/attack': return { player: null, text: 'The raider fleet attacks' };
    case 'invasion/landed': return { player: null, text: 'Raiders land on the island' };
    case 'caravans/wagonPlaced': return { player: event.by, text: 'A wagon joins the route' };
    case 'oil/disaster': return { player: null, text: 'An oil disaster strikes the island' };
    case 'gameLost': return { player: null, text: 'The island was lost' };
  }
}
