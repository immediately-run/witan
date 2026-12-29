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
  /** Follow the thread once this is sent. */
  follow?: boolean;
  /** An edit: the revision that the reader started from. */
  base?: Mark;
  /**
   * It was sent, and no answer says whether it was stored. Until one does, the text can't change:
   * another text would be another message, and the channel could get both (R-MB-7).
   */
  held?: "sending" | "unsure";
}

export class Drafts {
  private readonly rooms = new Map<string, Map<string, Draft>>();
  /** Sends that the host took over, whose thread the reader wants to follow: the key, and its channel. */
  private readonly follows = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  get(roomId: string, place: string): Draft | undefined {
    return this.rooms.get(roomId)?.get(place);
  }

  /** Keep this text. Its key stays as long as the text does, so that sending it twice sends it once. */
  write(roomId: string, place: string, body: string, base?: Mark): void {
    const before = this.get(roomId, place);
    if (before?.held || before?.body === body) return;
    this.set(roomId, place, { ...(base && { base }), ...before, body, key: crypto.randomUUID() });
  }

  setFollow(roomId: string, place: string, follow: boolean): void {
    this.set(roomId, place, { ...(this.get(roomId, place) ?? { body: "", key: crypto.randomUUID() }), follow });
  }

  /** What became of the send under this key. Nothing, if the text is no longer here. */
  hold(roomId: string, place: string, key: string, held: "sending" | "unsure"): void {
    const draft = this.get(roomId, place);
    if (draft?.key === key) this.set(roomId, place, { ...draft, held });
  }

  /** It was certainly not stored, so the text is the reader's again. */
  release(roomId: string, place: string, key: string): void {
    const draft = this.get(roomId, place);
    if (draft?.key === key) this.set(roomId, place, { ...draft, held: undefined });
  }

  /** This text was sent. What was written over it meanwhile stays. */
  sent(roomId: string, place: string, key: string): void {
    if (this.get(roomId, place)?.key === key) this.drop(roomId, place);
  }

  /** The host keeps this unanswered send now, so the field that it was written in is free. */
  handOver(roomId: string, place: string, key: string): void {
    const draft = this.get(roomId, place);
    if (draft?.key !== key || draft.held !== "unsure") return;
    if (draft.follow) this.follows.set(key, roomId);
    this.drop(roomId, place);
  }
  /** Whether the thread of this send was to be followed. It is asked once. */
  takeFollow(key: string): boolean {
    return this.follows.delete(key);
  }

  drop(roomId: string, place: string): void {
    if (this.rooms.get(roomId)?.delete(place)) this.tell();
  }

  /** The reader lost the channel: nothing written for it stays. */
  forgetRoom(roomId: string): void {
    for (const [key, of] of [...this.follows]) if (of === roomId) this.follows.delete(key);
    if (this.rooms.delete(roomId)) this.tell();
  }

  /** These are all the channels that the reader still has. */
  keepOnly(roomIds: ReadonlySet<string>): void {
    for (const roomId of [...this.rooms.keys()]) if (!roomIds.has(roomId)) this.forgetRoom(roomId);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private set(roomId: string, place: string, draft: Draft): void {
    const room = this.rooms.get(roomId) ?? new Map<string, Draft>();
    this.rooms.set(roomId, room.set(place, draft));
    this.tell();
  }

  private tell(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
