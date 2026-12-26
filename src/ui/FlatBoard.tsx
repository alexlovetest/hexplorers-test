// Complete's flat map follows the overhead 3D camera and uses the regular board input.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../i18n';
import { EventDieIcon } from './Dice';
import { throwFaces, VALUE_EVENT, type EventDieResult } from '../render/fx/eventDie';
import { numbersOf, type GameState } from '../engine';
import { speedOf, useUI, type UIStore } from '../game/store';
import { cancelPlacement, quickSpots } from '../game/commands';
import { bindHint, dragJob } from '../game/bindings';
import { explain, missReason } from './why';
import { session } from '../app/session';
import { toggleView, fitFlat, flatNow, flatView, flatZoomable, previewFlat, settleFlat } from '../app/viewMode';
import { sfx } from '../audio/sfx';
import { reducedMotion } from '../app/display';
import { riverStretches } from './flatArt';
import { FlatMap, type MapGestures } from './FlatMap';

export { FILL, HarbourBadge, NumberDisc } from './FlatMap';

type Layout = NonNullable<UIStore['flatLayout']>;

const gestures: MapGestures = {
  now: flatNow,
  view: flatView,
  zoomable: flatZoomable,
  preview: previewFlat,
  settle: settleFlat,
  fit: fitFlat,
  canPan: (button) => dragJob(button, useUI.getState().settings.mouse) === 'pan',
  cancel: () => {
    if (!cancelPlacement()) return false;
    sfx.play('click', { volume: 0.6, rate: 0.88 });
    return true;
  },
  suppressMenu: () => {
    const { settings, interaction, choice } = useUI.getState();
    return dragJob(2, settings.mouse) === 'pan' || interaction.kind !== 'idle' || choice !== null;
  },
};

type TargetKind = 'vertex' | 'edge' | 'hex';

const spotInput = {
  hover: (kind: TargetKind | null, id: number, x: number, y: number) => session.input?.hoverSpot(kind, id, x, y),
  press: (kind: TargetKind, id: number, pointer: string) => session.input?.pressSpot(kind, id, pointer),
};

const tileInput = {
  hover: (hex: number, x: number, y: number, touch?: boolean) => session.input?.hoverTile(hex, x, y, touch),
  miss: () => {
    const { interaction } = useUI.getState();
    if (interaction.kind !== 'idle') explain(missReason(interaction.kind));
  },
};

export function FlatBoard() {
  const layout = useUI((s) => s.flatLayout);
  const phase = useUI((s) => s.flatPhase);
  const view = useUI((s) => s.view);
  const screen = useUI((s) => s.screen);
  if (!layout || !phase || !view || screen !== 'game') return null;
  return <FullMap layout={layout} phase={phase} view={view} />;
}

function FullMap({ layout, phase, view }: { layout: Layout; phase: NonNullable<UIStore['flatPhase']>; view: GameState }) {
  const live = useUI((s) => s.mapPieces);
  const interaction = useUI((s) => s.interaction);
  const focus = useUI((s) => s.boardFocus);
  const preview = useUI((s) => s.previewSpot);
  const me = useUI((s) => s.me);
  const busy = useUI((s) => s.busy);
  const pulse = useRolledHexes();
  const tiles = session.world?.tiles;
  const stretches = useMemo(() => riverStretches(tiles?.tiles), [view.board, tiles]);
  return (
    <FlatMap
      view={view}
      pieces={live ?? view}
      layout={layout}
      phase={phase}
      gestures={gestures}
      interaction={interaction}
      me={me}
      focus={focus}
      spotInput={spotInput}
      tileInput={tileInput}
      quick={busy ? null : quickSpots()}
      preview={preview}
      pulse={pulse}
      stretches={stretches}
    >
      <FlatDice layout={layout} />
    </FlatMap>
  );
}

/** The tiles a roll paid out (and the number that paid them), lit for a moment once the dice have landed. */
function useRolledHexes() {
  const roll = useUI((s) => s.diceRoll);
  const speed = useUI(speedOf);
  const [hot, setHot] = useState<{ ids: Set<number>; total: number } | null>(null);
  useEffect(() => {
    if (!roll) return;
    const total = roll.dice[0] + roll.dice[1];
    if (total === 7) return;
    const show = setTimeout(() => {
      const s = useUI.getState().view;
      if (s) setHot({ ids: new Set(s.board.hexes.filter((h) => numbersOf(s, h).includes(total)).map((h) => h.id)), total });
    }, (SETTLED * 1000) / speed);
    const hide = setTimeout(() => setHot(null), (SETTLED * 1000) / speed + 1600);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [roll?.id]);
  return hot;
}

// -------------------------------------------------------------------- dice

/**
 * The dice on the flat map: two small cubes thrown in from the lower right. They strike the table
 * with the sound's first knock, bounce twice, tumble across it, rock to rest on the rolled faces,
 * then lift away. (Times in seconds, at normal speed; the sound's hits are in audio/sounds.ts.)
 */
const IMPACT = 0.14;
const SETTLED = 0.95;
const HOLD = 1.7;

/** Pips on a face, in a 3 x 3 grid (1 to 9, reading order). */
const PIP_CELLS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

/** Which face is where on the cube, and how to turn the cube to show each one on top. */
const FACES: { n: number; place: string }[] = [
  { n: 1, place: 'rotateY(0deg)' },
  { n: 6, place: 'rotateY(180deg)' },
  { n: 2, place: 'rotateY(90deg)' },
  { n: 5, place: 'rotateY(-90deg)' },
  { n: 3, place: 'rotateX(90deg)' },
  { n: 4, place: 'rotateX(-90deg)' },
];
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function Cube({ red, event = false }: { red: boolean; event?: boolean }) {
  return (
    <div className="fd-cube">
      {FACES.map((f) => (
        <div key={f.n} className={`fd-face${event ? ' event-face' : ''}`} style={{ transform: `${f.place} translateZ(calc(var(--die) / 2))` }}>
          {event ? <EventDieIcon face={VALUE_EVENT[f.n - 1]} /> : PIP_CELLS[f.n].map((c) => (
            <i key={c} className={red ? 'red' : undefined} style={{ gridArea: `${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** One die's throw: where it strikes, rolls to and rests, and how it turns on the way. */
function throwDie(el: HTMLElement, face: number, i: number, size: number, speed: number, still = false, count = 2) {
  const ms = (HOLD * 1000) / speed;
  const at = (t: number) => t / HOLD;
  const fx = (i - (count - 1) / 2) * 1.24 * size + rnd(-4, 4), fy = rnd(-5, 5);
  const ix = fx + size * rnd(1.5, 1.9), iy = fy + size * rnd(0.9, 1.2);
  const sx = ix + size * 1.9, sy = iy + size * 1.3;
  const along = (u: number) => `${ix + (fx - ix) * u}px, ${iy + (fy - iy) * u}px`;
  if (still) {
    // Reduced motion: the dice are simply there, face up.
    const [X, Y] = SHOW[face];
    el.style.transform = `translate(${along(1)})`;
    el.querySelector<HTMLElement>('.fd-cube')!.style.transform = `rotateX(${X}deg) rotateY(${Y}deg)`;
    return;
  }
  // The second die a beat behind the first, as in the sound.
  const lag = i * 0.03;
  const off = (t: number) => at(Math.min(HOLD, t + lag));
  el.animate(
    [
      { offset: 0, transform: `translate(${sx}px, ${sy}px) scale(1.7)`, opacity: 0, easing: 'cubic-bezier(.4,0,.9,.6)' },
      { offset: off(0.04), opacity: 1 },
      { offset: off(IMPACT), transform: `translate(${along(0)}) scale(1)`, easing: 'cubic-bezier(.2,.6,.5,1)' },
      { offset: off(0.19), transform: `translate(${along(0.1)}) scale(1.13)`, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { offset: off(0.23), transform: `translate(${along(0.18)}) scale(1)`, easing: 'cubic-bezier(.2,.6,.5,1)' },
      { offset: off(0.255), transform: `translate(${along(0.23)}) scale(1.05)`, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { offset: off(0.28), transform: `translate(${along(0.28)}) scale(1)`, easing: 'cubic-bezier(.25,.7,.35,1)' },
      { offset: off(0.75), transform: `translate(${along(1)}) scale(1)` },
      { offset: 1, transform: `translate(${along(1)}) scale(1)`, opacity: 1 },
    ],
    { duration: ms, fill: 'both' },
  );
  // Tumbling the way it travels, slowing, then rocking to rest square-ish to the table.
  const [X, Y] = SHOW[face];
  const Z = Math.round(rnd(-1, 1) * 2) * 90 + rnd(-14, 14);
  const turns = (n: number) => 360 * n;
  const rot = (x: number, y: number, z: number) => `rotateZ(${z}deg) rotateX(${x}deg) rotateY(${y}deg)`;
  const x0 = X - turns(2) - rnd(30, 150), y0 = Y + turns(1) + rnd(30, 150), z0 = Z + rnd(-60, 60);
  el.querySelector<HTMLElement>('.fd-cube')!.animate(
    [
      { offset: 0, transform: rot(x0, y0, z0), easing: 'cubic-bezier(.15,.5,.3,1)' },
      { offset: off(0.62), transform: rot(X + 9, Y - 5, Z), easing: 'ease-in-out' },
      { offset: off(0.68), transform: rot(X - 5, Y + 3, Z), easing: 'ease-in-out' },
      { offset: off(0.72), transform: rot(X + 2, Y - 1, Z), easing: 'ease-in-out' },
      { offset: off(0.76), transform: rot(X, Y, Z) },
      { offset: 1, transform: rot(X, Y, Z) },
    ],
    { duration: ms, fill: 'both' },
  );
}

/** On the flat map the dice are thrown onto the middle of the board, and the roll's sound with them. */
function FlatDice({ layout }: { layout: Layout }) {
  const roll = useUI((s) => s.diceRoll);
  const speed = useUI(speedOf);
  const [shown, setShown] = useState<{ id: number; faces: number[]; event?: EventDieResult; total: number } | null>(null);
  const first = useRef(true);
  const box = useRef<HTMLDivElement>(null);
  const size = Math.min(58, Math.max(34, layout.k * 0.56));
  useEffect(() => {
    // (Not for the roll already on the table when the map comes in.)
    if (first.current) {
      first.current = false;
      return;
    }
    if (!roll) return;
    setShown({ id: roll.id, faces: throwFaces(roll.dice, roll.event), event: roll.event, total: roll.dice[0] + roll.dice[1] });
    const knock = setTimeout(() => {
      if (!useUI.getState().paused) sfx.play('dice');
    }, (IMPACT * 1000) / speed);
    const gone = setTimeout(() => setShown(null), ((HOLD + 0.45) * 1000) / speed);
    return () => {
      clearTimeout(knock);
      clearTimeout(gone);
    };
  }, [roll?.id]);
  useEffect(() => {
    if (!shown || !box.current) return;
    const still = reducedMotion();
    box.current.querySelectorAll<HTMLElement>('.fd-die').forEach((el, i) => throwDie(el, shown.faces[i], i, size, speed, still, shown.faces.length));
    // (With Reduce motion they fade where they lie, as the dice landed without their throw.)
    const lift = box.current.animate([{ opacity: 1 }, still ? { opacity: 0 } : { opacity: 0, transform: 'translateY(-8%) scale(0.92)' }], { duration: 400 / speed, delay: (HOLD * 1000) / speed, easing: 'ease-in', fill: 'forwards' });
    return () => lift.cancel();
  }, [shown?.id]);
  if (!shown) return null;
  const seven = shown.total === 7;
  return (
    <div ref={box} key={shown.id} className={`flat-dice${seven ? ' seven' : ''}`} style={{ left: layout.cx, top: layout.cy, ['--die' as string]: `${size}px` } as CSSProperties} aria-hidden>
      {shown.event?.independentRed && <span className="fd-card-total">card total {shown.total}</span>}
      {shown.faces.map((_, i) => (
        <div key={i} className={`fd-die${(i === 0 && shown.event && !shown.event.independentRed || i === 3) ? ' red-body' : ''}`}>
          <div className="fd-shadow" />
          <Cube red={i === 1 && !shown.event} event={i === 2} />
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ switch

/** The 2D/3D switch: which view is on, and a press (or V) for the other. */
export function ViewToggle({ projector = false }: { projector?: boolean }) {
  const tr = useT();
  const mode = useUI((s) => s.viewMode);
  const binds = useUI((s) => s.settings.keys);
  const flat = mode === '2d';
  const key = bindHint('flat', binds);
  const keyHint = key ? ` (${key})` : '';
  return (
    <button
      type="button"
      className={`view-toggle${flat ? ' flat' : ''}`}
      aria-pressed={flat}
      aria-label={projector ? `${tr(flat ? 'Switch to 3D' : 'Switch to 2D')}${keyHint}` : flat ? `2D flat map${keyHint}` : `3D island, switch to 2D flat map${keyHint}`}
      title={projector ? `${tr(flat ? 'Switch to 3D' : 'Switch to 2D')}${keyHint}` : flat ? `Back to the 3D island${keyHint}` : `Flat map${keyHint}`}
      onClick={() => {
        sfx.play('card', { volume: 0.48, rate: flat ? 1.08 : 0.92 });
        toggleView();
      }}
    >
      <span className="vt-knob" aria-hidden />
      <span className={`vt-opt${flat ? '' : ' on'}`} aria-hidden>
        3D
      </span>
      <span className={`vt-opt${flat ? ' on' : ''}`} aria-hidden>
        2D
      </span>
    </button>
  );
}

