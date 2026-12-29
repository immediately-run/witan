// drafts.ts — unsent text, one draft for each place it was written for (THREADED_CHAT_SPEC §4).
// One `Drafts` belongs to one account. It is in memory only: this app may keep nothing on the
// device, so a reload loses it.
import type { Mark } from "../rooms/port";
import { markKey } from "./marks";

/** What the text is for: a new channel message, a reply in a thread, or an edit of a message. */
export const CHANNEL_PLACE = "channel";
export const threadPlace = (root: Mark): string => `thread:${markKey(root)}`;
export const editPlace = (target: Mark): string => `edit:${markKey(target)}`;

export interface Draft {
  body: string;
  /** The key this very text is sent under. Another text is another message, with a key of its own. */
  key: string;
}

export class Drafts {
  private readonly rooms = new Map<string, Map<string, Draft>>();
  private readonly listeners = new Set<() => void>();

  get(roomId: string, place: string): Draft | undefined {
    return this.rooms.get(roomId)?.get(place);
  }

  /** Keep this text. Its key stays as long as the text does, so that sending it twice sends it once. */
  write(roomId: string, place: string, body: string): void {
    if (this.get(roomId, place)?.body === body) return;
    const room = this.rooms.get(roomId) ?? new Map<string, Draft>();
    this.rooms.set(roomId, room);
    room.set(place, { body, key: crypto.randomUUID() });
    this.tell();
  }

  drop(roomId: string, place: string): void {
    if (this.rooms.get(roomId)?.delete(place)) this.tell();
  }

  /** This text was sent. What was written over it meanwhile stays. */
  sent(roomId: string, place: string, key: string): void {
    if (this.get(roomId, place)?.key === key) this.drop(roomId, place);
  }

  /** The reader lost the channel: nothing written for it stays. */
  forgetRoom(roomId: string): void {
    if (this.rooms.delete(roomId)) this.tell();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private tell(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
