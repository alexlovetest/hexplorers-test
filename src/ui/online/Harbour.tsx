import { useT } from '../../i18n';
// The harbour: an online room before it sets sail. A wide card over the sea: the code to pass on
// along its top; the crew on the left (the seats, and under them your own name, picture and
// colour, or the way aboard); the voyage on the right (the host's settings, or the same read out
// for everyone else) over the chat; and along its foot a line saying what the table is waiting
// for, beside the one thing to do about it (Set sail for the host, I'm ready for the others).
// Everything here is a request to the room; what shows is what the room says back (useOnline).
// On a phone it is one column, the whole screen, scrolling, the foot kept in reach.

import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { session } from '../../app/session';
import { sfx } from '../../audio/sfx';
import type { PlayerColor, PlayerCount, PlayerId } from '../../engine';
import type { BotDifficulty } from '../../engine/ai';
import { DIFFICULTY_BLURBS } from '../../engine/ai/profiles';
import { EXPANSIONS, PRESETS, expansionsOf, mixOf } from '../../engine/presets';
import { MAP_INFO } from '../../engine/maps';
import { QUICK_TALK, type ChatLine, type RoomInfo, type RoomSettings, type SeatInfo, type ServerConfig, type TimerPreset } from '../../net/protocol';
import { fetchConfig } from '../../online/api';
import { lineText } from '../../online/client';
import { loadProfile, saveProfile, type Profile } from '../../online/identity';
import { projectorUrl, roomUrl, spacedCode } from '../../online/links';
import { useUI } from '../../game/store';
import { amHost, mySeat, useOnline } from '../../online/store';
import { QUICK_WORDS } from '../../online/words';
import { PLAYER_PALETTE, PRESET_COLORS } from '../../render/board/palette';
import { AVATAR_CHOICES, AvatarFace, avatarName } from '../Avatar';
import { LineIcon, type LineIconName } from '../LineIcons';
import { Morph } from '../Morph';
import { QrCard, RoomQr } from './QrCard';
import { LinkPill } from './Overlays';
import { PlayerInterfaceSelector } from '../PlayerInterfaceSelector';
import { ProjectorControls } from '../ProjectorControls';
import { SeatStanding } from './ratings/TierBadge';
import '../../styles/online.css';

// (A seat's profile, block and report, and inviting a friend: loaded once the harbour shows.)
const SeatMenu = lazy(() => import('./safety/SeatMenu'));
const InviteFriend = lazy(() => import('./friends/InviteFriend'));

const press = () => (sfx.unlock(), sfx.play('click'));

const DIFFICULTIES: [BotDifficulty, string][] = [
  ['easy', 'Easy'],
  ['normal', 'Normal'],
  ['hard', 'Hard'],
];

const TIMER_NAMES: Record<TimerPreset, string> = { relaxed: 'Relaxed clock', standard: 'Standard clock', brisk: 'Brisk clock', off: 'No clock' };

/** A colour the room will show: a preset's id, or #rrggbb (else the seat's colour as given). */
const paint = (c: string) => (PLAYER_PALETTE[c as PlayerColor]?.ui ?? (/^#[0-9a-f]{6}$/i.test(c) ? c : '#8a7a62'));

function Seg<T extends string | number | boolean>({ opts, value, on, label, disabled, disabledOf }: { opts: [T, string][]; value: T; on: (v: T) => void; label: string; disabled?: boolean; disabledOf?: (v: T) => boolean }) {
  const tr = useT();
  return (
    <div className={`seg${disabled ? ' disabled' : ''}`} role="group" aria-label={label}>
      {opts.map(([k, text]) => (
        <button key={String(k)} type="button" disabled={disabled || disabledOf?.(k)} className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => (press(), on(k))}>
          {tr.copy(text)}
        </button>
      ))}
    </div>
  );
}

export default function Harbour() {
  const tr = useT();
  const [config, setConfig] = useState<ServerConfig | null>(null);
  useEffect(() => {
    let live = true;
    void fetchConfig().then((result) => {
      if (live && result.ok) setConfig(result.config);
    });
    return () => { live = false; };
  }, []);
  const local = config?.localGuestsOnly === true;
  const code = useOnline((s) => s.code);
  const room = useOnline((s) => s.room);
  const you = useOnline((s) => s.you);
  const link = useOnline((s) => s.link);
  const closedWhy = useOnline((s) => s.closedWhy);
  const rejoin = useOnline((s) => s.rejoin);
  const upgrade = useOnline((s) => s.upgrade);
  const playing = useOnline((s) => s.playing);
  const watch = useOnline((s) => s.watch);
  const projector = useUI((s) => !!s.online?.projector);
  const twin = useOnline((s) => s.twin);
  const me = useOnline(mySeat);
  const host = useOnline(amHost);
  const [qr, setQr] = useState<null | { url: string; title: string }>(null);
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  // (Come aboard as another sailor, this tab's own: its face is its own too.)
  useEffect(() => {
    if (!twin) setProfile(loadProfile());
  }, [twin]);
  const keep = (p: Profile) => {
    setProfile(p);
    saveProfile(p);
  };
  // Subtle lobby cues as friends come aboard or the crew finishes readying up (silent on first render).
  const harbourCue = useRef<{ humans: number; allReady: boolean } | null>(null);
  useEffect(() => {
    if (!room || projector) {
      harbourCue.current = null;
      return;
    }
    const humans = room.seats.filter((s) => s.kind === 'human');
    const others = humans.filter((s) => !(room.host === s.user || room.host === String(s.seat)));
    const allReady = humans.length > 1 && others.length > 0 && others.every((s) => s.ready);
    const prev = harbourCue.current;
    harbourCue.current = { humans: humans.length, allReady };
    if (!prev) return;
    if (allReady && !prev.allReady) sfx.play('bell', { volume: 0.48 });
    else if (humans.length > prev.humans) sfx.play('step', { volume: 0.48 });
  }, [room, projector]);
  // Leaving a seat others can see asks once: the button says so, and a second press leaves.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(false), 3500);
    return () => clearTimeout(t);
  }, [leaving]);
  const leave = () => {
    press();
    if (me && !leaving && !closedWhy) return setLeaving(true);
    session.leaveRoom();
  };
  const pc = paint(me?.color ?? profile.color);
  const card = (body: React.ReactNode, wide = false) => (
    <motion.section
      className={`harbour title-card parchment menu-page${wide ? ' wide' : ''}${projector ? ' projector-harbour' : ''}`}
      aria-label={tr(projector ? 'Projector mode' : 'Harbour')}
      style={{ ['--pc' as string]: pc }}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8, transition: { duration: 0.2 } }}
    >
      {/* (The way out leads the head, at its top left, as on every page.) */}
      <div className="page-head">
        <button className={`back-btn${leaving ? ' armed' : ''}`} onClick={leave} aria-live="polite">
          <LineIcon name="back" size={18} />
          <Morph>{tr(leaving ? 'Leave? Your seat opens' : 'Leave')}</Morph>
        </button>
        <span className="menu-seal">
          <LineIcon name="crew" size={22} />
        </span>
        <h2>
          {tr(projector ? 'Projector mode' : 'Harbour')}
          {room && !projector && <small className="harbour-whose">{hostLine(room, host, tr)}</small>}
        </h2>
        <LinkPill inline />
        {projector && <ProjectorControls />}
      </div>
      {body}
    </motion.section>
  );
  if (closedWhy || upgrade) {
    return (
      <div className="title-screen harbour-screen">
        {card(
          <div className="soon">
            <p className="soon-lead">{tr(upgrade ? 'A new version is out' : 'Not this time')}</p>
            <p>{upgrade ? tr('Reload the page to come aboard with the new version.') : tr.copy(closedWhy ?? '')}</p>
            <div className="title-actions">
              {upgrade ? (
                <button className="btn gold large" onClick={() => location.reload()}>
                  <LineIcon name="refresh" size={20} />
                  {tr("Reload")}
                </button>
              ) : (
                <>
                  {!projector && rejoin && code && (
                    <button className="btn gold large" onClick={() => (press(), void session.join(code))}>
                      <LineIcon name="play" size={20} />
                      {tr("Play in this tab")}
                    </button>
                  )}
                  <button className={`btn ${rejoin ? 'ghost' : 'gold'} large`} onClick={() => (press(), session.leaveRoom())}>
                    <LineIcon name="home" size={20} />
                    {tr("Back to title")}
                  </button>
                </>
              )}
            </div>
          </div>,
        )}
      </div>
    );
  }
  if (projector) {
    const waiting = link === 'open' && you && room?.phase === 'harbour' && room.settings.spectators === 'link' && !playing;
    const opening = playing || (room && room.phase !== 'harbour');
    return (
      <div className="title-screen harbour-screen">
        {waiting ? card(<ProjectorHarbour room={room} publicOrigin={config?.publicOrigin} />, true) : card(
          <p className="page-note harbour-wait" role="status">
            {tr(link === 'offline' || link === 'reconnecting' ? 'Waiting for the network…' : opening ? 'Opening the board…' : 'Rowing out to the harbour…')}
          </p>,
        )}
      </div>
    );
  }
  if (twin) {
    return (
      <div className="title-screen harbour-screen">
        {card(
          <div className="soon twin-choice">
            <p className="soon-lead">{tr("You’re aboard in another tab")}</p>
            <p>{tr("This browser is already in this harbour, in another tab. Play here instead, or come aboard as another player (a guest of this tab’s own: handy for trying it out on one computer).")}</p>
            <div className="title-actions">
              <button className="btn gold large" onClick={() => (press(), void session.room?.choose('here'))}>
                <LineIcon name="play" size={20} />
                {tr("Play in this tab")}
              </button>
              <button className="btn ghost large" onClick={() => (press(), void session.room?.choose('another'))}>
                <LineIcon name="userPlus" size={20} />
                {tr("Join as another player")}
              </button>
            </div>
          </div>,
        )}
      </div>
    );
  }
  if (!room || !you || !code) {
    return (
      <div className="title-screen harbour-screen">
        {card(
          <p className="page-note harbour-wait" role="status">
            {tr(link === 'offline' ? 'Waiting for the network…' : 'Rowing out to the harbour…')}
          </p>,
        )}
      </div>
    );
  }
  const seats = room.seats.slice(0, room.settings.seats);
  const hosting = host;
  const open = seats.find((s) => s.kind === 'open');
  const url = roomUrl(code);
  const claim = (seat: PlayerId) => {
    press();
    session.room?.claim(seat, profile);
  };
  const aboard = seats.filter((s) => s.kind === 'human').length;
  return (
    <div className="title-screen harbour-screen">
      {card(
        <>
          <Invite code={code} url={url} watchUrl={room.settings.spectators === 'link' ? roomUrl(code, true) : null} projectorLink={hosting && room.settings.spectators === 'link' && config?.publicOrigin ? projectorUrl(code, config.publicOrigin) : null} spectators={room.spectators} local={local} onQr={() => setQr({ url, title: 'Point a camera here to come aboard' })} />
          <div className="harbour-grid">
            <section className="harbour-col" aria-labelledby="harbour-crew">
              <h3 id="harbour-crew" className="harbour-h">
                Crew{' '}
                <small>
                  <Morph>{`${tr.format('peopleAboard', { count: aboard })} · ${tr.format('seatCount', { count: seats.length })}`}</Morph>
                </small>
              </h3>
              {!me && !watch && open && <ComeAboard profile={profile} onProfile={keep} onClaim={() => claim(open.seat)} />}
              <ul className={`seats${seats.length >= 5 ? ' many' : ''}`} aria-label={tr("Seats")}>
                {seats.map((s) => (
                  <SeatCard key={s.seat} seat={s} isHostSeat={room.host === String(s.seat) || (!!s.user && room.host === s.user)} difficulty={room.settings.botDifficulty} controls={{ mine: me?.seat === s.seat, local, host: hosting, canClaim: !me && !watch, onClaim: () => claim(s.seat) }} />
                ))}
              </ul>
              {!me && (watch || !open) && <p className="page-note">{tr(watch ? 'You’re watching from the quay.' : 'Every seat is taken: you can watch from the quay.')}</p>}
              {me && (
                <MySeat
                  seat={me}
                  profile={profile}
                  onProfile={(p) => {
                    keep(p);
                    session.room?.claim(me.seat, p);
                  }}
                  onHandoff={(url) => setQr({ url, title: 'Point the other device’s camera here: your seat moves to it' })}
                />
              )}
            </section>
            <section className="harbour-col" aria-labelledby="harbour-voyage">
              <h3 id="harbour-voyage" className="harbour-h">
                Voyage{' '}
                <small>
                  <Morph>{tr(hosting ? 'yours to set' : 'the host sets it')}</Morph>
                </small>
              </h3>
              {hosting ? <HostSettings settings={room.settings} people={aboard} local={local} /> : <VoyageSummary settings={room.settings} />}
              <HarbourChat seats={seats} freeChat={room.settings.freeChat} mine={me?.seat ?? null} />
            </section>
          </div>
          {/* (Just above Ready and Set sail, which stay in reach however long the card: a refusal is seen where it was asked.) */}
          {!watch && !playing && <PlayerInterfaceSelector expansions={room.settings.modules.length > 0} />}
          <Notices />
          <HarbourBar seats={seats} settings={room.settings} hostName={seats.find((s) => s.kind === 'human' && (room.host === s.user || room.host === String(s.seat)))?.name ?? null} hosting={hosting} playing={playing} watch={watch} />
        </>,
        true,
      )}
      <AnimatePresence>{qr && <QrCard key="qr" url={qr.url} code={code} title={qr.title} onClose={() => setQr(null)} />}</AnimatePresence>
    </div>
  );
}

export function ProjectorHarbour({ room, publicOrigin }: { room: RoomInfo; publicOrigin?: string }) {
  const tr = useT();
  const seats = room.seats.slice(0, room.settings.seats);
  const connected = seats.filter((s) => s.kind === 'human' && s.online).length;
  const url = publicOrigin ? roomUrl(room.code, false, publicOrigin) : null;
  return (
    <div className="projector-lobby">
      <section className="projector-invite" aria-label={tr('Player invitation')}>
        <span className="invite-label">{tr('Room code')}</span>
        <b className="room-code" aria-label={tr.format('roomCodeLabel', { code: room.code.split('').join(' ') })}>
          {spacedCode(room.code)}
        </b>
        {url && (
          <>
            <p className="qr-title">{tr('Scan to join as a player')}</p>
            <RoomQr url={url} />
            <p className="projector-invite-url">{url}</p>
          </>
        )}
      </section>
      <div className="projector-lobby-detail">
        <section className="harbour-col" aria-labelledby="projector-seats">
          <h3 className="harbour-h" id="projector-seats">{tr('Seats')} <small>{tr.format('connectedPlayers', { count: connected })}</small></h3>
          <ul className="seats" aria-labelledby="projector-seats">
            {seats.map((seat) => (
              <SeatCard key={seat.seat} seat={seat} isHostSeat={room.host === String(seat.seat)} difficulty={room.settings.botDifficulty} />
            ))}
          </ul>
        </section>
        <section className="harbour-col" aria-labelledby="projector-rules">
          <h3 className="harbour-h" id="projector-rules">{tr('Rules')}</h3>
          <VoyageSummary settings={room.settings} projector />
        </section>
        <p className="page-note projector-wait" role="status">{tr('Waiting for the host to start…')}</p>
      </div>
    </div>
  );
}

/** Whose harbour this is, under its name. */
function hostLine(room: RoomInfo, host: boolean, tr: ReturnType<typeof useT>): string {
  if (host) return tr('You’re the host');
  const h = room.seats.find((s) => s.kind === 'human' && (room.host === s.user || room.host === String(s.seat)));
  return h ? tr.format('hostVoyage', { name: h.name }) : '';
}

/**
 * The card's foot, in reach however long the card: what the table is waiting for, in a line, and
 * the one thing for you to do about it (Set sail for the host, Ready for the others).
 */
function HarbourBar({ seats, settings, hostName, hosting, playing, watch }: { seats: SeatInfo[]; settings: RoomSettings; hostName: string | null; hosting: boolean; playing: boolean; watch: boolean }) {
  const tr = useT();
  const me = useOnline(mySeat);
  const host = useOnline(amHost);
  const room = useOnline((s) => s.room);
  // Set sail with someone not ready yet asks once: the button names them.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  const others = seats.filter((s) => s.kind === 'human' && !(room && (room.host === s.user || room.host === String(s.seat))));
  const waiting = others.filter((s) => !s.ready && s.online !== false);
  const offline = others.filter((s) => !s.ready && s.online === false);
  const open = seats.filter((s) => s.kind === 'open').length;
  const unfilled = open + offline.length;
  const blocked = unfilled > 0 && !settings.botsFill;
  const needsConfirm = waiting.length > 0 || (offline.length > 0 && settings.botsFill);
  const unready = [...waiting, ...offline];
  const names = (xs: SeatInfo[]) => xs.length <= 2
    ? new Intl.ListFormat(tr.language).format(xs.map((seat) => seat.name))
    : tr.format('peopleCount', { count: xs.length });
  let status: string;
  if (playing) status = 'Setting sail: the island is rising…';
  else if (watch) status = 'You’re watching from the quay. The voyage starts when the host sets sail.';
  else if (hosting) {
    status =
      blocked ? tr.format('openSeatsBlocked', { count: unfilled })
      : waiting.length ? tr.format('waitingReady', { names: names(waiting) })
      : offline.length ? tr.format('waitingOffline', { names: names(offline) })
      : others.length ? 'Everyone’s ready. Set sail when you like.'
      : open ? tr.format('openSeatsWithBots', { count: open })
      : 'Set sail when you like.';
  } else if (me) status = me.ready ? tr.format('waitingHost', { name: hostName ?? tr('the host') }) : 'Say you’re ready when you are.';
  else status = 'Take a seat to play.';
  const start = () => {
    press();
    if (needsConfirm && !armed) return setArmed(true);
    setArmed(false);
    session.room?.start(waiting.length > 0);
  };
  return (
    <div className="title-actions harbour-actions harbour-bar">
      <p className="harbour-status" role="status" aria-live="polite">
        {tr.copy(status)}
      </p>
      {/* (The host's Set sail is their word: only the others say they're ready.) */}
      {me && !playing && me.kind === 'human' && !host && (
        <button className={`btn ${me.ready ? 'ghost' : 'gold'} large harbour-go`} aria-pressed={!!me.ready} onClick={() => (press(), session.room?.ready(!me.ready))}>
          {/* (Ready, the button is the way back: no tick on it, so the tick stays the seat's word for ready.) */}
          {!me.ready && <LineIcon name="check" size={20} />}
          <Morph>{tr(me.ready ? 'Not ready yet' : 'I’m ready')}</Morph>
        </button>
      )}
      {hosting && !playing && (
        <button className={`btn gold large harbour-go${armed ? ' armed' : ''}`} onClick={start} aria-disabled={blocked} disabled={blocked}>
          <LineIcon name="ship" size={20} />
          <Morph>{armed ? tr.format('startWithout', { names: names(unready) }) : tr('Set sail')}</Morph>
        </button>
      )}
    </div>
  );
}

/** The voyage as the host set it, for everyone else: the same things the host's settings show, read-only. */
function VoyageSummary({ settings: s, projector = false }: { settings: RoomSettings; projector?: boolean }) {
  const tr = useT();
  const preset = PRESETS.find((p) => p.id === s.preset);
  const modules = projector ? expansionsOf(s.modules) : [];
  const moduleNames = EXPANSIONS.filter((e) => modules.includes(e.id)).map((e) => tr.copy(e.name)).join(', ');
  const rows: [string, string][] = [
    ['Expansions', projector ? moduleNames || 'Base game' : preset?.name ?? (s.modules.length ? `${s.modules.length} expansions` : 'Base game')],
    ['Players', String(s.seats)],
    ['Points to win', String(s.victoryPoints)],
    ['Clock', TIMER_NAMES[s.timer]],
    ['Crew', DIFFICULTIES.find(([d]) => d === s.botDifficulty)?.[1] ?? s.botDifficulty],
    ['Empty seats', s.botsFill ? 'Crew sails them' : 'Stay empty'],
    ['Take-backs', s.takeBacks === false ? 'None' : 'Allowed'],
  ];
  if (projector) rows.splice(1, 0, ['Map', s.map === 'custom' ? 'Custom map' : MAP_INFO[s.map]?.name ?? s.map]);
  else rows.push(['Table talk', s.freeChat ? 'Free chat' : 'Quick talk']);
  if (s.friendlyRobber) rows.push(['Robber', 'Friendly']);
  if (s.eventDeck) rows.push(['Dice', 'Event deck']);
  return (
    <dl className="voyage-summary">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{tr.copy(k)}</dt>
          {/* (A value the host just changed morphs into the new one, so the change is seen without a flash.) */}
          <dd>
            <Morph>{tr.copy(v)}</Morph>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The room's code and the ways to pass it on (and, where the room lets anyone watch, the link to watch). */
function Invite({ code, url, watchUrl, projectorLink, spectators, local, onQr }: { code: string; url: string; watchUrl: string | null; projectorLink: string | null; spectators: number; local: boolean; onQr: () => void }) {
  const tr = useT();
  const [copied, setCopied] = useState<null | 'join' | 'watch' | 'projector'>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (copyTimer.current && clearTimeout(copyTimer.current)), []);
  const canShare = !local && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async (which: 'join' | 'watch' | 'projector', link: string) => {
    press();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(which);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      // (No clipboard here: the link is selected to copy by hand.)
      window.prompt(tr('Copy this link'), link);
    }
  };
  const share = async (link: string, text: string) => {
    press();
    try {
      // (A link and one short line, no title: iOS's targets join them, and a title comes out twice.)
      await navigator.share({ url: link, text });
    } catch {
      /* (cancelled) */
    }
  };
  const watchLabel = copied === 'watch' ? tr('Watch link copied') : tr('Copy the link to watch');
  const watchTitle = spectators > 0 && copied !== 'watch' ? `${watchLabel} · ${tr.format('watcherCount', { count: spectators })}` : watchLabel;
  return (
    <div className="invite">
      <div className="invite-code">
        <span className="invite-label">{tr("Room code")}</span>
        <b className="room-code" aria-label={tr.format('roomCodeLabel', { code: code.split('').join(' ') })}>
          {spacedCode(code)}
        </b>
      </div>
      {/* (One quiet group: Set sail or I'm ready is the harbour's one gold button. The familiar ways,
          the QR code and the watchers' link, are icons with their names in a tip.) */}
      <div className="invite-actions" role="group" aria-label={tr("Pass the code on")}>
        {canShare && (
          <button className="btn ghost small" onClick={() => void share(url, tr.format('shareRoom', { code: spacedCode(code) }))}>
            <LineIcon name="share" size={16} />
            {tr("Share invite")}
          </button>
        )}
        <button className={`btn ghost small invite-copy${copied === 'join' ? ' copied' : ''}`} onClick={() => void copy('join', url)} aria-live="polite">
          <LineIcon name={copied === 'join' ? 'check' : 'copy'} size={16} />
          <Morph>{tr(copied === 'join' ? 'Link copied' : canShare ? 'Copy link' : 'Copy invite link')}</Morph>
        </button>
        <button className="icon-btn tip" data-tip={tr("QR code")} aria-label={tr("Show a QR code to scan")} onClick={() => (press(), onQr())}>
          <LineIcon name="qr" size={18} />
        </button>
        {watchUrl && (
          <button
            className={`icon-btn tip invite-watch${copied === 'watch' ? ' copied' : ''}`}
            data-tip={watchTitle}
            aria-label={watchTitle}
            onClick={() => void copy('watch', watchUrl)}
          >
            <LineIcon name={copied === 'watch' ? 'check' : 'eye'} size={18} />
            {spectators > 0 && (
              <span className="invite-badge" aria-hidden>
                {spectators}
              </span>
            )}
          </button>
        )}
        {projectorLink && (
          <button className={`btn ghost small invite-copy${copied === 'projector' ? ' copied' : ''}`} onClick={() => void copy('projector', projectorLink)} aria-live="polite">
            <LineIcon name={copied === 'projector' ? 'check' : 'copy'} size={16} />
            <Morph>{tr(copied === 'projector' ? 'Projector link copied' : 'Copy projector link')}</Morph>
          </button>
        )}
        {!local && <Suspense fallback={null}><InviteFriend code={code} /></Suspense>}
        <span className="sr-only" role="status">
          {copied === 'watch' ? watchLabel : ''}
        </span>
      </div>
    </div>
  );
}

/** A seat: who's in it (or that it's open), whether they're ready and here, and what the host can do with it. */
function SeatCard({ seat: s, isHostSeat, difficulty, controls }: {
  seat: SeatInfo;
  isHostSeat: boolean;
  difficulty: BotDifficulty;
  controls?: { mine: boolean; host: boolean; canClaim: boolean; onClaim: () => void; local: boolean };
}) {
  const tr = useT();
  const { mine = false, host = false, canClaim = false, onClaim, local = true } = controls ?? {};
  // Removing someone asks once, in the menu: the item says so, and a second press removes them.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  const safety = useRef<HTMLSpanElement>(null);
  // (A seat opened or emptied loses its menu, and the focus with it: it waits on the seat instead.)
  const card = useRef<HTMLLIElement>(null);
  const keepFocus = () => card.current?.focus({ preventScroll: true });
  const room = () => session.room;
  const level = s.difficulty ?? difficulty;
  const levelName = DIFFICULTIES.find(([d]) => d === level)?.[1] ?? level;
  const status =
    s.kind === 'open' ? 'Open'
    : s.kind === 'bot' ? `Crew · ${levelName}`
    : s.online === false ? 'Away from the harbour'
    : isHostSeat ? 'Hosting'
    : s.ready ? 'Ready'
    : 'Not ready yet';
  const publicStatus = controls ? '' : s.kind === 'human' ? [
    s.online === undefined ? '' : tr(s.online ? 'Connected' : 'Not connected'),
    isHostSeat || s.ready === undefined ? '' : tr(s.ready ? 'Ready' : 'Not ready'),
  ].filter(Boolean).join(' · ') : s.kind === 'bot' ? tr.format('projectorBot', { difficulty: tr.copy(levelName) }) : '';
  const ready = s.ready || (isHostSeat && s.kind === 'human');
  // (The host's ways with a seat, in one menu: a person's, and the profile, block and report
  // SeatMenu keeps, opened from here by its own button, which stays out of sight.)
  const items: MenuItem[] =
    !host || mine ? []
    : s.kind === 'bot' ?
      [
        ...DIFFICULTIES.map(([d, name]): MenuItem => ({ key: d, label: tr.copy(name), checked: level === d, on: () => room()?.seatBot(s.seat, d) })),
        { key: 'open', label: tr('Open this seat'), icon: 'minus', on: () => (room()?.seatBot(s.seat, null), keepFocus()), divide: true },
      ]
    : s.kind === 'human' ?
      [
        { key: 'host', label: tr('Make host'), icon: 'crown', on: () => room()?.transfer(s.seat) },
        { key: 'kick', label: armed ? tr.format('removePlayerConfirm', { name: s.name }) : tr('Remove from the harbour'), icon: 'exit', armed, keep: !armed, on: () => (armed ? (room()?.kick(s.seat), setArmed(false), keepFocus()) : setArmed(true)) },
        ...(!local && s.user ? [{ key: 'safety', label: tr('Profile, block or report'), icon: 'user', divide: true, on: () => safety.current?.querySelector<HTMLButtonElement>('.seat-menu-btn')?.click() } satisfies MenuItem] : []),
      ]
    : [];
  return (
    <li ref={card} tabIndex={-1} className={`seat-card ${s.kind}${mine ? ' mine' : ''}${ready ? ' ready' : ''}`} style={{ ['--pc' as string]: s.kind === 'open' ? 'transparent' : paint(s.color) }}>
      <span className="seat-face">
        {s.kind === 'open' ? <span className="face open-face" aria-hidden /> : <AvatarFace code={s.avatar ?? -1} name={s.name} color={(PLAYER_PALETTE[s.color as PlayerColor] ? s.color : 'red') as PlayerColor} />}
        {s.kind === 'human' && (controls || s.online !== undefined) && <i className={`presence ${s.online === false ? 'off' : 'on'}`} aria-label={tr(s.online === false ? 'Not connected' : 'Connected')} />}
      </span>
      <span className="seat-text">
        <b>
          <span className="seat-name" title={controls ? undefined : s.name || undefined}>{s.kind === 'open' ? tr('Open seat') : s.name}</span>
          {mine && <span className="you-tag">{tr("you")}</span>}
          {isHostSeat && <span className="host-tag">{tr("host")}</span>}
        </b>
        {(controls || publicStatus) && (
          <small>
            {ready && s.kind === 'human' && s.online !== false && (controls || !isHostSeat) && <LineIcon name="check" size={14} />}
            <Morph>{controls ? tr.copy(status) : publicStatus}</Morph>
          </small>
        )}
        {controls && s.kind === 'human' && <SeatStanding tier={s.tier} rating={s.rating} reliability={s.reliability} />}
      </span>
      {controls && <span className="seat-actions">
        {s.kind === 'open' && canClaim && (
          <button className="btn ghost small" onClick={onClaim}>
            {tr("Take seat")}
          </button>
        )}
        {s.kind === 'open' && host && (
          <button className="btn ghost small" onClick={() => (press(), room()?.seatBot(s.seat, difficulty))} aria-label={tr("Add crew to this seat")}>
            <LineIcon name="bot" size={16} />
            {tr("Add crew")}
          </button>
        )}
        {items.length > 0 && <MoreMenu label={s.kind === 'bot' ? `${s.name}: crew difficulty, or open the seat` : `${s.name}: make host, remove, profile`} items={items} onClose={() => setArmed(false)} />}
        {!local && s.kind === 'human' && !mine && (
          <span ref={safety} className={items.length > 0 ? 'seat-safety hidden' : 'seat-safety'}>
            <Suspense fallback={null}>
              <SeatMenu seat={s} />
            </Suspense>
          </span>
        )}
      </span>}
    </li>
  );
}

type MenuItem = { key: string; label: string; icon?: LineIconName; on: () => void; checked?: boolean; keep?: boolean; armed?: boolean; divide?: boolean };

/**
 * A small menu behind a "⋯" button: the seat's rarer ways, out of the row until asked for. A menu
 * by the book: arrows move along it, Escape or a press outside closes it, and the focus goes
 * back to its button.
 */
function MoreMenu({ label, items, onClose }: { label: string; items: MenuItem[]; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = (focus = true) => {
    setOpen(false);
    onClose?.();
    if (focus) btn.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // (Only the menu: not the harbour behind it too.)
      e.stopImmediatePropagation();
      close();
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (at + 1) % all.length : e.key === 'ArrowUp' ? (at - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
    if (e.key === 'Tab') return close(false);
    if (to === null) return;
    e.preventDefault();
    all[to]?.focus();
  };
  return (
    <span className="more-menu">
      <button ref={btn} type="button" className="icon-btn seat-more tip" data-tip={open ? undefined : 'More'} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => (press(), open ? close() : setOpen(true))}>
        <LineIcon name="more" size={18} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div key="menu" id={id} ref={list} role="menu" aria-label={label} className="more-pop parchment" onKeyDown={move} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            {items.map((it) => (
              <button
                key={it.key}
                type="button"
                tabIndex={-1}
                role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={it.checked}
                className={`more-item${it.armed ? ' armed' : ''}${it.divide ? ' divide' : ''}`}
                onClick={() => {
                  press();
                  if (it.keep) return it.on();
                  // (The focus back on the menu's button first: a sheet opened from here gives it back there.)
                  close();
                  it.on();
                }}
              >
                {it.checked !== undefined ? <span className="more-tick">{it.checked && <LineIcon name="check" size={16} />}</span> : it.icon ? <LineIcon name={it.icon} size={16} /> : null}
                <Morph>{it.label}</Morph>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  );
}

/** Taking a seat: the name and face you'll have at the table, chosen right here. */
function ComeAboard({ profile, onProfile, onClaim }: { profile: Profile; onProfile: (p: Profile) => void; onClaim: () => void }) {
  const tr = useT();
  return (
    <div className="come-aboard" style={{ ['--pc' as string]: paint(profile.color) }}>
      <div className="come-aboard-row">
        <span className="come-aboard-face">
          <AvatarFace code={profile.avatar} name={profile.name.trim() || '?'} color={faceColor(profile.color)} />
        </span>
        <label>
          {tr('Your name')}
          <input type="text" value={profile.name} maxLength={18} autoComplete="nickname" onChange={(e) => onProfile({ ...profile, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && profile.name.trim() && onClaim()} />
        </label>
        <button className="btn gold" onClick={onClaim} disabled={!profile.name.trim()}>
          {tr('Take a seat')}
        </button>
      </div>
      <FacePicker profile={profile} onPick={(avatar) => onProfile({ ...profile, avatar })} />
    </div>
  );
}

/** A colour as a face can be drawn in (a preset's id; your own colour draws as red's). */
const faceColor = (c: string) => (PLAYER_PALETTE[c as PlayerColor] ? c : 'red') as PlayerColor;

/** The faces to choose from: your initial, the crew's portraits and the crests. */
function FacePicker({ profile, onPick }: { profile: Profile; onPick: (a: number) => void }) {
  const tr = useT();
  return (
    <div className="field" role="group" aria-label={tr('Your picture')}>
      <span className="field-label">{tr('Your picture')}</span>
      <div className="avatar-choices compact">
        {AVATAR_CHOICES.map((a) => (
          <button key={a} className={`avatar-choice tip ${profile.avatar === a ? 'on' : ''}`} data-tip={avatarName(a)} aria-label={avatarName(a)} aria-pressed={profile.avatar === a} onClick={() => (press(), onPick(a))}>
            <AvatarFace code={a} name={profile.name.trim() || '?'} color={faceColor(profile.color)} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Your own seat: your name, picture and colour (changed at once, for everyone), leaving it, and moving it to another device. */
function MySeat({ seat, profile, onProfile, onHandoff }: { seat: SeatInfo; profile: Profile; onProfile: (p: Profile) => void; onHandoff: (url: string) => void }) {
  const tr = useT();
  const handoff = useOnline((s) => s.handoff);
  const code = useOnline((s) => s.code);
  const asked = useRef(false);
  const [name, setName] = useState(seat.name);
  useEffect(() => setName(seat.name), [seat.name]);
  // The room's transfer link, once asked for: the token rides in the fragment, never a query.
  useEffect(() => {
    if (handoff && asked.current && code) {
      asked.current = false;
      onHandoff(`${roomUrl(code)}#seat=${handoff}`);
    }
  }, [handoff]);
  // (Colours other people have: picked out of the room's active seats, which change rarely.)
  const seatCount = useOnline((s) => s.room?.settings.seats ?? 4);
  const seats = useOnline((s) => s.room?.seats);
  const taken = useMemo(() => new Set(seats?.slice(0, seatCount).filter((x) => x.seat !== seat.seat && x.kind !== 'open').map((x) => x.color)), [seats, seatCount, seat.seat]);
  // (What the table shows is the seat's: the face as the room has it, with the name being typed.)
  const face: Profile = { name, color: seat.color, avatar: seat.avatar ?? profile.avatar };
  const rename = () => {
    const n = name.trim();
    if (n && n !== seat.name) onProfile({ ...face, name: n });
    else setName(seat.name);
  };
  return (
    <div className="my-seat">
      <label className="my-name">
        {tr('Your name')}
        <input type="text" value={name} maxLength={18} autoComplete="nickname" onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      <FacePicker profile={face} onPick={(avatar) => onProfile({ ...face, avatar })} />
      <div className="field" role="group" aria-label={tr('Your colour')}>
        <span className="field-label">{tr('Your colour')}</span>
        <div className="swatches">
          {PRESET_COLORS.map((c) => (
            <button key={c.id} className={`swatch tip ${seat.color === c.id ? 'on' : ''}`} data-tip={taken.has(c.id) ? tr.format('colorTaken', { color: tr.copy(c.name) }) : tr.copy(c.name)} disabled={taken.has(c.id)} style={{ background: PLAYER_PALETTE[c.id].ui }} aria-label={tr.copy(c.name)} aria-pressed={seat.color === c.id} onClick={() => (press(), onProfile({ ...face, color: c.id }))} />
          ))}
        </div>
      </div>
      <div className="my-seat-links">
        <button className="link-btn" onClick={() => (press(), session.room?.unclaim())}>
          <LineIcon name="exit" size={16} />
          {tr('Leave this seat')}
        </button>
        <button
          className="link-btn"
          onClick={() => {
            press();
            asked.current = true;
            if (handoff && code) {
              asked.current = false;
              onHandoff(`${roomUrl(code)}#seat=${handoff}`);
            } else session.room?.handoff();
          }}
        >
          <LineIcon name="device" size={16} />
          {tr('Continue on another device')}
        </button>
      </div>
    </div>
  );
}

/** What the host sets: the table, the mix, the clock, the crew and the house rules. */
function HostSettings({ settings: s, people, local }: { settings: RoomSettings; people: number; local: boolean }) {
  const tr = useT();
  const uid = useId();
  const set = (p: Partial<RoomSettings>) => session.room?.settings(p);
  const preset = PRESETS.find((p) => p.id === s.preset);
  const choosePreset = (id: string | null) => {
    const p = PRESETS.find((x) => x.id === id);
    const mix = mixOf(p ? [...p.expansions] : []);
    set({ preset: p?.id ?? 'custom', modules: mix.modules, map: mix.map, knobs: mix.knobs, victoryPoints: mix.target });
  };
  return (
    <div className="options host-settings">
      <div className="options-body">
        <div className="field" role="group" aria-label={tr("Players")}>
          <span className="field-label">{tr("Players")}</span>
          <Seg<PlayerCount> label={tr("Players")} opts={[[3, '3'], [4, '4'], [5, '5'], [6, '6']]} value={s.seats} on={(seats) => set({ seats })} disabledOf={(n) => n < people} />
        </div>
        <div className="field" role="group" aria-label={tr("Turn clock")}>
          <span className="field-label">{tr("Turn clock")}</span>
          <Seg<TimerPreset> label={tr("Turn clock")} opts={[['relaxed', 'Relaxed'], ['standard', 'Standard'], ['brisk', 'Brisk'], ['off', 'Off']]} value={s.timer} on={(timer) => set({ timer })} />
        </div>
        <div className="field wide" role="group" aria-label={tr("Expansions")}>
          <span className="field-label">{tr("Expansions")}</span>
          <div className="chips">
            <button className={!s.modules.length ? 'on' : ''} aria-pressed={!s.modules.length} onClick={() => (press(), choosePreset(null))}>
              {tr("Base game")}
            </button>
            {PRESETS.map((p) => (
              <button key={p.id} className={`tip ${preset === p ? 'on' : ''}`} data-tip={p.blurb} aria-pressed={preset === p} onClick={() => (press(), choosePreset(p.id))}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field" role="group" aria-label={tr("Crew")} aria-describedby={`${uid}-crew-note`}>
          <span className="field-label">{tr("Crew")}</span>
          <Seg<BotDifficulty> label={tr("Crew")} opts={DIFFICULTIES} value={s.botDifficulty} on={(botDifficulty) => set({ botDifficulty })} />
          <span className="field-hint" id={`${uid}-crew-note`}>
            {DIFFICULTY_BLURBS[s.botDifficulty]}
          </span>
        </div>
        <div className="field wide" role="group" aria-label={tr("Empty seats")}>
          <span className="field-label">{tr("Empty seats")}</span>
          <Seg<boolean> label={tr("Empty seats")} opts={[[true, 'Crew sails them'], [false, 'Stay empty']]} value={s.botsFill} on={(botsFill) => set({ botsFill })} />
        </div>
        <div className="field" role="group" aria-label={tr("Take-backs")}>
          <span className="field-label">{tr("Take-backs")}</span>
          <Seg<boolean> label={tr("Take-backs")} opts={[[true, 'Allowed'], [false, 'None']]} value={s.takeBacks} on={(takeBacks) => set({ takeBacks })} />
        </div>
        <div className="field wide" role="group" aria-label={tr("Watchers")}>
          <span className="field-label">{tr("Watchers")}</span>
          <Seg<RoomSettings['spectators']> label={tr("Watchers")} opts={[['link', 'Anyone with the link'], ['none', 'Nobody']]} value={s.spectators} on={(spectators) => set({ spectators })} />
        </div>
        {!local && <div className="field" role="group" aria-label={tr("Table talk")}>
          <span className="field-label">{tr("Table talk")}</span>
          <Seg<boolean> label={tr("Table talk")} opts={[[false, 'Quick talk'], [true, 'Free chat']]} value={s.freeChat} on={(freeChat) => set({ freeChat })} />
        </div>}
      </div>
    </div>
  );
}

/** The harbour's chat: a few lines, the quick words, and a line to type where the room allows it. */
function HarbourChat({ seats, freeChat, mine }: { seats: SeatInfo[]; freeChat: boolean; mine: PlayerId | null }) {
  const chat = useOnline((s) => s.chat);
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const shown = chat.slice(-30);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [chat.length]);
  const by = useMemo(() => new Map(seats.map((s) => [s.seat, s])), [seats]);
  const quick = ['hello', 'goodLuck', 'oneMoment', 'thanks'] as const satisfies readonly (typeof QUICK_TALK)[number][];
  return (
    <section className="harbour-chat" aria-label="Harbour talk">
      <div className="chat-lines" ref={list} role="log" aria-live="polite">
        {shown.length === 0 && <p className="chat-empty">Nobody has said anything yet.</p>}
        {shown.map((l: ChatLine) => {
          const s = l.from === null ? undefined : by.get(l.from);
          return (
            <div key={l.id} className={`chat-line${l.from !== null && l.from === mine ? ' mine' : ''}`}>
              <span className="chat-who" style={{ ['--pc' as string]: s ? paint(s.color) : undefined }}>
                {s ? s.name : 'The table'}
              </span>
              <span>{lineText(l)}</span>
            </div>
          );
        })}
      </div>
      <div className="chat-quick">
        {quick.map((q) => (
          <button key={q} className="chip-btn" onClick={() => (press(), session.room?.chat('', q))}>
            {QUICK_WORDS[q]}
          </button>
        ))}
      </div>
      {freeChat && (
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            press();
            session.room?.chat(draft);
            setDraft('');
          }}
        >
          <input type="text" value={draft} maxLength={240} placeholder="Say something…" aria-label="Message" onChange={(e) => setDraft(e.target.value)} />
          <button className="btn gold small" type="submit" disabled={!draft.trim()}>
            <LineIcon name="send" size={16} />
            Send
          </button>
        </form>
      )}
    </section>
  );
}

/** The room's notices, a moment each. */
function Notices() {
  const notices = useOnline((s) => s.notices);
  return (
    <div className="harbour-notices" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {notices.map((n) => (
          <motion.p key={n.id} className={`harbour-notice${n.kind === 'error' ? ' bad' : ''}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
            {n.text}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
