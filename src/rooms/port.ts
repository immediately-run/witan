// port.ts — everything Witan asks of the host about channels, in one place. The host owns the
// authority, the service tokens, the retry keys' prefix, the outbox and the read marks
// (THREADED_CHAT_SPEC §2–§5); this app sees what the port gives it and decides no right.
//
// The SDK has no channels yet (IR-340). Its adapter will implement `Rooms`, and nothing else in
// this app has to change. Until then the platform gets `unsupportedRooms`, and `npm run dev` and
// the tests get the in-memory channels of demoRooms.ts.

/** A place in a room's log. Position and id go together: a position alone proves nothing (R-MB-8). */
export interface Mark {
  position: number;
  id: string;
}

export const REACTIONS = ["like", "thanks", "eyes"] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Channel {
  id: string;
  /** Untrusted text, like every name here. */
  name: string;
  space: { id: string; name: string };
  /** What the reader may do now: read, or read and write. */
  right: "r" | "rw";
  /** Something here is unread: a root, or a reply in a followed thread. */
  unread: boolean;
}

/** A message as its edits and reactions have left it. */
export interface Message {
  mark: Mark;
  /** The author's name as the host resolved it. An agent is one by the host's word, never by its name. */
  from: { name: string; agent: boolean };
  /** Sent by the person who reads. */
  mine: boolean;
  ts: number;
  /** Plain text; empty when the message was removed. */
  body: string;
  /** Somebody else wrote it, and it is beyond what the reader has read of these roots or this thread. */
  unread?: true;
  removed?: true;
  /** The mark of the last edit. Without one, the message is as it was sent. */
  revision?: Mark;
  reactions?: { name: Reaction; count: number; mine?: true }[];
  /** This app sent it, so this app may edit it. */
  editable?: true;
  /** `own`: this app may remove it. `ask`: the host asks the person in a dialog of its own. */
  removable?: "own" | "ask";
}

export interface Root extends Message {
  summary: { replies: number; last: { ts: number } | null; repliers: string[] };
  /** The thread has a reply that the reader has not read. */
  unreadReplies: boolean;
  following: boolean;
}

/** `gone`: the mark that a page was to follow is no longer there, so what was read may be wrong. */
export type Page<T> = { items: T[]; more: boolean } | { gone: true };

/** A send whose outcome nobody knows, and not one that is on its way. The host keeps its text and key. */
export interface PendingSend {
  key: string;
  body: string;
  /** The thread it belongs to; absent for a message to the channel. */
  thread?: Mark;
}

/**
 * Where the reader is, as the host says. It names nothing that is not on this app's own list: for a
 * channel that is archived, unreadable or not opened to this app, the host draws the view itself.
 */
export interface InboxState {
  /** Tells accounts apart, and nothing more. Null when signed out. */
  account: string | null;
  /** The space of the route. Absent on the route of all spaces. */
  spaceId?: string;
  roomId?: string;
  thread?: Mark;
  message?: Mark;
}
export type InboxTarget = Pick<InboxState, "spaceId" | "roomId" | "thread" | "message">;

export type RoomErrorCode =
  /** No right to it, or no such channel: one answer for both. */
  | "forbidden"
  /** Certainly not stored: somebody can read now who could not before. */
  | "audienceChanged"
  /**
   * An edit: certainly not stored, for it named another revision than the current one. A send: something
   * is stored under its key already. A key stands for one text, so that is this message.
   */
  | "conflict"
  /** Certainly not stored: too fast (`retryAfter` seconds), or a `limit` is reached. */
  | "quotaExceeded"
  | "tooLarge"
  /** What it answers or changes is no longer there. */
  | "gone"
  /** It names what can't be: a thread by a message that is no root, for one. */
  | "invalid"
  /** This part of channels is switched off, for now. */
  | "unavailable"
  /** No receipt came. It may have been stored, and the host keeps it as a PendingSend. */
  | "unknownOutcome"
  | "unsupported";

/** Whose limit it is: the sender's own, the channel's, the space's, or that of the unresolved sends. */
export type Limit = "sender" | "channel" | "space" | "pending";

export class RoomError extends Error {
  readonly code: RoomErrorCode;
  readonly detail: { retryAfter?: number; limit?: Limit };
  constructor(code: RoomErrorCode, detail: RoomError["detail"] = {}) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

export interface RoomListener {
  /** Something happened in the room, or to the reader's own marks in it. A hint to read again, never the content (R-TC-8). */
  changed(): void;
  /** The right to read it, or the reader's yes to this app, has ended. Nothing more comes from this watch. */
  ended(): void;
}

export interface Rooms {
  readonly supported: boolean;

  // Both are for useSyncExternalStore: `state` returns the same object until it changes.
  state(): InboxState;
  onState(listener: () => void): () => void;
  navigate(target: InboxTarget): Promise<void>;

  /** The channels opened to this app that the reader may read now. */
  list(): Promise<Channel[]>;
  /** The list changed: a channel came or went, or its name, right or unread state is another one. */
  onList(listener: () => void): () => void;
  watch(roomId: string, listener: RoomListener): () => void;

  readRoots(roomId: string, after?: Mark): Promise<Page<Root>>;
  /** The replies, in order, and the root beside them. */
  readThread(roomId: string, root: Mark, after?: Mark): Promise<Page<Message> & { root?: Root }>;

  /** One `key` is one message, however often it is sent. */
  send(roomId: string, message: { body: string; re?: Mark }, key: string): Promise<Mark>;
  edit(roomId: string, target: Mark, edit: { expected: Mark; body: string }, key: string): Promise<void>;
  react(roomId: string, target: Mark, name: Reaction, present: boolean, key: string): Promise<void>;
  remove(roomId: string, target: Mark): Promise<void>;

  pending(roomId: string): Promise<PendingSend[]>;
  /** Sends the same bytes under the same key again. Whoever can still read gets the receipt of a stored one. */
  retry(roomId: string, key: string): Promise<Mark>;
  discard(roomId: string, key: string): Promise<void>;

  /**
   * These messages were on the screen. It is no position: the host adds them to what this frame showed
   * before, and moves the reader's mark over the part without a gap that it delivered itself (R-TC-7).
   */
  markRootsRead(roomId: string, shown: Mark[]): Promise<void>;
  markThreadRead(roomId: string, root: Mark, shown: Mark[]): Promise<void>;
  follow(roomId: string, root: Mark, on: boolean): Promise<void>;
}

const refuse = () => Promise.reject(new RoomError("unsupported"));
const SIGNED_OUT: InboxState = { account: null };

/** What the platform gets until the SDK has channels. */
export const unsupportedRooms: Rooms = {
  supported: false,
  state: () => SIGNED_OUT,
  onState: () => () => {},
  navigate: refuse,
  list: refuse,
  onList: () => () => {},
  watch: () => () => {},
  readRoots: refuse,
  readThread: refuse,
  send: refuse,
  edit: refuse,
  react: refuse,
  remove: refuse,
  pending: refuse,
  retry: refuse,
  discard: refuse,
  markRootsRead: refuse,
  markThreadRead: refuse,
  follow: refuse,
};
