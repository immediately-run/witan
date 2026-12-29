// demoRooms.ts — channels in memory, for `npm run dev` and the tests. The platform never loads this.
// It keeps the promises of port.ts that the views rely on: one key is one message, an edit names the
// revision it replaces, a removal erases the text and keeps the place, and `gone` for a wrong mark.
import {
  RoomError,
  type Channel,
  type InboxState,
  type Mark,
  type Message,
  type Page,
  type PendingSend,
  type Reaction,
  type RoomListener,
  type Root,
  type Rooms,
} from "./port";

interface Stored {
  mark: Mark;
  from: string;
  agent: boolean;
  ts: number;
  body: string;
  root: number;
  removed: boolean;
  revision?: Mark;
  reactions: Map<Reaction, Set<string>>;
}

interface Room {
  id: string;
  name: string;
  space: { id: string; name: string };
  right: "r" | "rw" | null;
  head: number;
  log: Stored[];
  keys: Map<string, { content: string; mark: Mark }>;
  pending: PendingSend[];
  /** By thread, and 0 for the roots: how far the reader has read, and which messages were shown. */
  scopes: Map<number, { read: number; shown: Set<number>; following: boolean }>;
}

export const ME = "Rae";
type Verb = "list" | "readRoots" | "readThread" | "send" | "edit" | "react" | "remove" | "retry" | "follow" | "pending" | "markRootsRead";

export function createDemoRooms({ pageSize = 50, now = () => Date.now() }: { pageSize?: number; now?: () => number } = {}) {
  const rooms = new Map<string, Room>();
  const stateListeners = new Set<() => void>();
  const listListeners = new Set<() => void>();
  const watchers = new Map<string, Set<RoomListener>>();
  const interceptors = new Map<Verb, ((run: () => unknown) => unknown)[]>();
  let state: InboxState = { account: "rae" };

  const tellList = () => [...listListeners].forEach((l) => l());
  const tell = (id: string) => {
    [...(watchers.get(id) ?? [])].forEach((l) => l.changed());
    tellList();
  };

  /** Runs a verb after a turn, or hands it to whoever waits for the next one. */
  const verb = async <T>(name: Verb | null, run: () => T): Promise<T> => {
    await Promise.resolve();
    const waiting = name && interceptors.get(name)?.shift();
    return waiting ? ((await waiting(run)) as T) : run();
  };

  const readable = (id: string): Room => {
    const room = rooms.get(id);
    if (!room?.right) throw new RoomError("forbidden");
    return room;
  };
  const writable = (id: string): Room => {
    const room = readable(id);
    if (room.right !== "rw") throw new RoomError("forbidden");
    return room;
  };
  const find = (room: Room, mark: Mark): Stored => {
    const found = room.log.find((m) => m.mark.position === mark.position && m.mark.id === mark.id);
    if (!found) throw new RoomError("gone");
    return found;
  };
  const nextMark = (room: Room): Mark => ({ position: ++room.head, id: `m${room.head}` });

  const append = (room: Room, from: string, body: string, re?: Mark, agent = false): Mark => {
    const parent = re && find(room, re);
    if (parent?.removed) throw new RoomError("gone");
    const mark = nextMark(room);
    room.log.push({ mark, from, agent, ts: now(), body, root: parent?.root ?? mark.position, removed: false, reactions: new Map() });
    return mark;
  };
  /** One key is one act: the same again gives the first mark, and something else is refused. */
  const once = (room: Room, key: string, content: unknown, act: () => Mark): Mark => {
    const canonical = JSON.stringify(content);
    const before = room.keys.get(key);
    if (before) {
      if (before.content !== canonical) throw new RoomError("conflict");
      return before.mark;
    }
    const mark = act();
    room.keys.set(key, { content: canonical, mark });
    return mark;
  };

  const ROOTS = 0;
  const scopeOf = (room: Room, root: number) => {
    const scope = room.scopes.get(root) ?? { read: 0, shown: new Set<number>(), following: false };
    room.scopes.set(root, scope);
    return scope;
  };
  const isRoot = (m: Stored) => m.root === m.mark.position;
  const isUnread = (room: Room, m: Stored) => !m.removed && m.from !== ME && m.mark.position > scopeOf(room, isRoot(m) ? ROOTS : m.root).read;
  /** Moves the mark over what was shown without a gap, as the host does. */
  const read = (room: Room, root: number, all: Stored[], marks: Mark[]): boolean => {
    const scope = scopeOf(room, root);
    const before = scope.read;
    marks.forEach((m) => scope.shown.add(m.position));
    for (const { mark } of all) {
      if (mark.position <= scope.read) continue;
      if (!scope.shown.has(mark.position)) break;
      scope.read = mark.position;
    }
    return scope.read > before;
  };

  const shown = (room: Room, m: Stored): Message => {
    const mine = m.from === ME;
    const reactions = [...m.reactions].filter(([, by]) => by.size > 0).map(([name, by]) => ({ name, count: by.size, ...(by.has(ME) && { mine: true as const }) }));
    return {
      mark: m.mark,
      from: { name: m.from, agent: m.agent },
      mine,
      ts: m.ts,
      body: m.body,
      ...(isUnread(room, m) && { unread: true as const }),
      ...(m.removed && { removed: true as const }),
      ...(m.revision && { revision: m.revision }),
      ...(reactions.length > 0 && { reactions }),
      ...(mine && !m.removed && room.right === "rw" && { editable: true as const }),
      ...(!m.removed && (mine ? { removable: "own" as const } : room.right === "rw" && { removable: "ask" as const })),
    };
  };
  const repliesTo = (room: Room, root: number) => room.log.filter((m) => m.root === root && m.mark.position !== root);
  const unreadReplies = (room: Room, root: number) => repliesTo(room, root).some((m) => isUnread(room, m));
  const asRoot = (room: Room, m: Stored): Root => {
    const replies = repliesTo(room, m.mark.position).filter((r) => !r.removed);
    const last = replies.at(-1);
    return {
      ...shown(room, m),
      summary: {
        replies: replies.length,
        last: last ? { ts: last.ts } : null,
        repliers: [...new Set(replies.map((r) => r.from).reverse())].slice(0, 3),
      },
      unreadReplies: unreadReplies(room, m.mark.position),
      following: scopeOf(room, m.mark.position).following,
    };
  };
  const channelOf = (room: Room): Channel => ({
    id: room.id,
    name: room.name,
    space: room.space,
    right: room.right!,
    unread: room.log.some((m) => isRoot(m) && (isUnread(room, m) || (scopeOf(room, m.root).following && unreadReplies(room, m.root)))),
  });
  const page = <T>(all: Stored[], after: Mark | undefined, map: (m: Stored) => T): Page<T> => {
    const from = after ? all.findIndex((m) => m.mark.position === after.position && m.mark.id === after.id) + 1 : 0;
    if (after && from === 0) return { gone: true };
    return { items: all.slice(from, from + pageSize).map(map), more: all.length > from + pageSize };
  };

  const port: Rooms = {
    supported: true,
    state: () => state,
    onState: (l) => (stateListeners.add(l), () => void stateListeners.delete(l)),
    navigate: ({ spaceId, roomId, thread, message }) => verb(null, () => control.setState({ spaceId, roomId, thread, message })),

    list: () => verb("list", () => [...rooms.values()].filter((r) => r.right).map(channelOf)),
    onList: (l) => (listListeners.add(l), () => void listListeners.delete(l)),
    watch: (id, l) => {
      const set = watchers.get(id) ?? new Set();
      watchers.set(id, set.add(l));
      return () => void set.delete(l);
    },

    readRoots: (id, after) => verb("readRoots", () => {
      const room = readable(id);
      return page(room.log.filter(isRoot), after, (m) => asRoot(room, m));
    }),
    readThread: (id, root, after) => verb("readThread", () => {
      const room = readable(id);
      const first = room.log.find((m) => m.mark.position === root.position && m.mark.id === root.id);
      if (!first) return { gone: true as const };
      if (!isRoot(first)) throw new RoomError("invalid");
      return { ...page(repliesTo(room, root.position), after, (m) => shown(room, m)), root: asRoot(room, first) };
    }),

    send: (id, message, key) => verb("send", () => {
      const room = writable(id);
      const mark = once(room, key, message, () => append(room, ME, message.body, message.re));
      tell(id);
      return mark;
    }),
    edit: (id, target, { expected, body }, key) => verb("edit", () => {
      const room = writable(id);
      once(room, key, { target, expected, body }, () => {
        const m = find(room, target);
        const current = m.revision ?? m.mark;
        if (m.removed) throw new RoomError("gone");
        if (current.position !== expected.position || current.id !== expected.id) throw new RoomError("conflict");
        m.body = body;
        return (m.revision = nextMark(room));
      });
      tell(id);
    }),
    react: (id, target, name, present, key) => verb("react", () => {
      const room = writable(id);
      once(room, key, { target, name, present }, () => {
        const by = find(room, target).reactions;
        const people = by.get(name) ?? new Set();
        by.set(name, people);
        if (present) people.add(ME);
        else people.delete(ME);
        return nextMark(room);
      });
      tell(id);
    }),
    remove: (id, target) => verb("remove", () => control.remove(id, target)),

    pending: (id) => verb("pending", () => [...readable(id).pending]),
    retry: (id, key) => verb("retry", () => {
      const room = readable(id);
      const sent = room.pending.find((p) => p.key === key);
      if (!sent) throw new RoomError("gone");
      // One that was stored is only answered again; a new one needs the right to write.
      if (!room.keys.has(key)) writable(id);
      const mark = once(room, key, { body: sent.body, re: sent.thread }, () => append(room, ME, sent.body, sent.thread));
      room.pending = room.pending.filter((p) => p !== sent);
      tell(id);
      return mark;
    }),
    discard: (id, key) => verb(null, () => {
      const room = readable(id);
      room.pending = room.pending.filter((p) => p.key !== key);
    }),

    markRootsRead: (id, marks) => verb("markRootsRead", () => {
      const room = readable(id);
      if (read(room, ROOTS, room.log.filter(isRoot), marks)) tellList();
    }),
    markThreadRead: (id, root, marks) => verb(null, () => {
      const room = readable(id);
      if (read(room, root.position, repliesTo(room, root.position), marks)) tell(id);
    }),
    follow: (id, root, on) => verb("follow", () => {
      scopeOf(readable(id), root.position).following = on;
      tell(id);
    }),
  };

  /** What the rest of the world does: other people, the host, the network. */
  const control = {
    setState(patch: Partial<InboxState>) {
      state = { ...state, ...patch };
      [...stateListeners].forEach((l) => l());
    },
    addRoom({ space = { id: "s1", name: "Launch" }, right = "rw", ...r }: { id: string; name: string; space?: Room["space"]; right?: Room["right"] }) {
      rooms.set(r.id, { ...r, space, right, head: 0, log: [], keys: new Map(), pending: [], scopes: new Map() });
      tellList();
    },
    post(roomId: string, from: string, body: string, re?: Mark, agent = false): Mark {
      const mark = append(rooms.get(roomId)!, from, body, re, agent);
      tell(roomId);
      return mark;
    },
    /** Somebody else's edit in the same name, so that an open edit is out of date. */
    rewrite(roomId: string, target: Mark, body: string) {
      const room = rooms.get(roomId)!;
      const m = find(room, target);
      m.body = body;
      m.revision = nextMark(room);
      tell(roomId);
    },
    remove(roomId: string, target: Mark) {
      const m = find(rooms.get(roomId)!, target);
      m.removed = true;
      m.body = "";
      m.reactions.clear();
      delete m.revision;
      tell(roomId);
    },
    setRight(roomId: string, right: Room["right"]) {
      rooms.get(roomId)!.right = right;
      // A watch ends with access, and access that returns is told by the list alone.
      if (!right) {
        const ended = [...(watchers.get(roomId) ?? [])];
        watchers.delete(roomId);
        ended.forEach((l) => l.ended());
      }
      tellList();
    },
    /** A backup is put back: the first message is another one than before. */
    restore(roomId: string) {
      const [first] = rooms.get(roomId)!.log;
      first.mark = { ...first.mark, id: `restored-${first.mark.id}` };
      tell(roomId);
    },
    /** The next call of this verb goes through `act`, which may fail, wait, or `run` it. */
    next(name: Verb, act: (run: () => unknown) => unknown) {
      interceptors.set(name, [...(interceptors.get(name) ?? []), act]);
    },
    failNext(name: Verb, error: unknown) {
      control.next(name, () => Promise.reject(error));
    },
    /** The next send gets no receipt. The host keeps it, and `stored` says whether it arrived. */
    loseReceipt(roomId: string, stored: boolean) {
      const original = port.send;
      port.send = async (id, message, key) => {
        port.send = original;
        if (stored) await original(id, message, key);
        rooms.get(roomId)!.pending.push({ key, body: message.body, ...(message.re && { thread: message.re }) });
        throw new RoomError("unknownOutcome");
      };
    },
    bodies: (roomId: string) => rooms.get(roomId)!.log.map((m) => m.body),
  };

  return { rooms: port, control };
}

/** The channels `npm run dev` starts with. */
export function seededDemoRooms() {
  let clock = Date.now() - 26 * 3_600_000;
  const demo = createDemoRooms({ now: () => (clock = Math.min(clock + 47 * 60_000, Date.now())) });
  const { control } = demo;
  control.addRoom({ id: "release", name: "release" });
  control.addRoom({ id: "design", name: "design" });
  control.addRoom({ id: "announcements", name: "announcements", space: { id: "s2", name: "Company" }, right: "r" });
  const plan = control.post("release", "Ben", "The build for Thursday is on staging.\nCan somebody try the sign-in page on a phone?");
  control.post("release", ME, "Doing it now.", plan);
  control.post("release", "Ada", "Works on mine. The keyboard covers the button on a small screen, though.", plan);
  control.post("release", "Triage", "Two open tickets mention that button.", plan, true);
  const mine = control.post("release", ME, "Release notes are ready to read.");
  control.rewrite("release", mine, "Release notes are ready to read: notes/thursday.md");
  control.remove("release", control.post("release", "Ada", "wrong channel"));
  control.post("release", "Ada", "Who has the checklist?");
  control.post("announcements", "Cleo", "The office is closed on Friday.");
  control.setState({ spaceId: undefined, roomId: "release" });
  return demo;
}
