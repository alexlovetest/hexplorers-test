import { sfx } from '../audio/sfx';
import type { PlayerId } from '../engine';
import { BOT_PACE, animSpeed, useUI } from '../game/store';
import type { RoomClient } from './client';
import { showRoomInUrl } from './links';
import type { RemoteHost } from './remoteHost';

interface SessionHooks {
  selectProfile(projector: boolean): void;
  onGame(room: RoomClient, host: RemoteHost): void;
  onConcessionChanged(host: RemoteHost): void;
  onReconnect(host: RemoteHost): void;
  onClosed(room: RoomClient, why: string): void;
  onLeave(host: RemoteHost): void;
}

/** Owns the room connection. The room client owns the remote host; the presentation borrows it. */
export class OnlineSession {
  private currentRoom: RoomClient | null = null;
  private closed = false;
  private joinRequest = 0;

  constructor(private hooks: SessionHooks) {}

  get room() {
    return this.currentRoom;
  }

  isCurrent(room: RoomClient) {
    return this.currentRoom === room && !this.closed;
  }

  async join(code: string, o: { watch?: boolean; projector?: boolean; seat?: string } = {}) {
    const request = ++this.joinRequest;
    // Solo play does not need the room client or its connection code.
    const { RoomClient } = await import('./client');
    if (request !== this.joinRequest) return;
    this.leaveRoom();

    const projector = !!o.projector;
    this.hooks.selectProfile(projector);
    const watch = projector || !!o.watch;
    const link = { code, watch, projector };
    let myRoomSeat: PlayerId | null = null;
    let roomSeats: readonly { seat: PlayerId; kind: string }[] = [];
    let conceded = false;
    let lastChatBell = 0;
    const room = new RoomClient(code, { watch, projector, seatToken: o.seat }, {
      onGame: (host) => {
        if (this.isCurrent(room)) this.hooks.onGame(room, host);
      },
      onRoom: (info, you) => {
        const ui = useUI.getState();
        const on = ui.online;
        if (!on || !this.isCurrent(room)) return;
        myRoomSeat = you?.seat ?? null;
        roomSeats = info.seats;
        // The room decides who may send free text and what points this client may see.
        const points = info.results ? info.seats.map((x) => info.results!.standings.find((r) => r.seat === x.seat)?.points ?? 0) : undefined;
        const next = { ...on, freeChat: info.settings.freeChat && !you?.quick && !watch && you?.seat !== null, rated: info.settings.rated, points };
        if (next.freeChat !== on.freeChat || next.rated !== on.rated || next.points?.join() !== on.points?.join()) ui.set({ online: next });
        const mine = myRoomSeat === null ? null : info.seats.find((x) => x.seat === myRoomSeat);
        const gaveUp = !!mine?.conceded;
        if (gaveUp !== conceded) {
          conceded = gaveUp;
          if (room.host) this.hooks.onConcessionChanged(room.host);
        }
      },
      onChat: (line) => {
        if (!this.isCurrent(room)) return;
        const ui = useUI.getState();
        ui.pushChat(line);
        const sender = line.player >= 0 ? roomSeats.find((x) => x.seat === line.player) : undefined;
        if (sender?.kind === 'human' && line.player !== myRoomSeat && !ui.settings.chatMuted) {
          const now = Date.now();
          if (now - lastChatBell > 1500) {
            lastChatBell = now;
            sfx.play('bell', { volume: 0.36, rate: 1.15 });
          }
        }
      },
      onPaused: (on) => {
        if (this.isCurrent(room)) useUI.getState().set({ paused: on });
      },
      onReconnect: () => {
        if (this.isCurrent(room) && room.host) this.hooks.onReconnect(room.host);
      },
      onClosed: (why) => {
        if (!this.isCurrent(room)) return;
        this.closed = true;
        this.hooks.onClosed(room, why);
      },
    });
    this.currentRoom = room;
    this.closed = false;
    room.waitScale = () => BOT_PACE[useUI.getState().settings.botPace] / Math.max(0.25, animSpeed());
    useUI.getState().set({ screen: 'harbour', modal: null, online: { ...link, freeChat: false }, chat: [], chatUnread: 0 });
    showRoomInUrl(link);
    await room.open();
  }

  leave(keepProfile = false) {
    this.joinRequest++;
    this.leaveRoom();
    if (!keepProfile) this.hooks.selectProfile(false);
  }

  private leaveRoom() {
    const room = this.currentRoom;
    this.currentRoom = null;
    if (room?.host) this.hooks.onLeave(room.host);
    room?.leave();
    const ui = useUI.getState();
    if (ui.online || ui.screen === 'harbour') ui.set({ online: null, ...(ui.screen === 'harbour' && { screen: 'title' }) });
    if (room) showRoomInUrl(null);
  }
}
