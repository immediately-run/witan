import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Composer from "../components/Composer";
import HistoryNote from "../components/HistoryNote";
import LiveRegion from "../components/LiveRegion";
import MessageItem from "../components/MessageItem";
import Notice from "../components/Notice";
import PendingSends from "../components/PendingSends";
import Scroller from "../components/Scroller";
import Thread from "../components/Thread";
import { COPY } from "../data/copy";
import { useFocusFallback } from "../hooks/useFocusFallback";
import { useLive } from "../hooks/useLive";
import { useNarrow } from "../hooks/useNarrow";
import { useNewMessages } from "../hooks/useNewMessages";
import { useRevision } from "../hooks/useRevision";
import { useAnnounce } from "../lib/announce";
import { ConversationContext, type Conversation } from "../lib/conversation";
import { timeOf } from "../lib/display";
import { CHANNEL_PLACE, Drafts, threadPlace } from "../lib/drafts";
import { firstUnread, markKey, sameMark } from "../lib/marks";
import { rereader } from "../lib/pages";
import { useInbox, useRooms } from "../rooms/context";
import type { Channel, Mark, RoomErrorCode, Root } from "../rooms/port";
import "./Room.css";

function ThreadButton({ root, open, onOpen }: { root: Root; open: boolean; onOpen: () => void }) {
  const { replies, last, repliers } = root.summary;
  return (
    <button className="link thread-button" data-thread={markKey(root.mark)} aria-expanded={open} onClick={onOpen}>
      {replies === 0 ? COPY.replyInThread : `${COPY.replies(replies)} · ${repliers.join(", ")}`}
      {last && ` · ${COPY.lastReply(timeOf(last.ts))}`}
      {root.unreadReplies && <span className="badge">{COPY.newReplies}</span>}
    </button>
  );
}

/** What one account has on the screen besides messages: unsent text, and where each list was left. */
class Kept {
  readonly drafts = new Drafts();
  private readonly positions = new Map<string, Map<string, number>>();

  positionsIn(roomId: string): Map<string, number> {
    const there = this.positions.get(roomId) ?? new Map<string, number>();
    this.positions.set(roomId, there);
    return there;
  }
  forget(roomId: string): void {
    this.drafts.forgetRoom(roomId);
    this.positions.delete(roomId);
  }
  keepOnly(roomIds: ReadonlySet<string>): void {
    this.drafts.keepOnly(roomIds);
    for (const roomId of [...this.positions.keys()]) if (!roomIds.has(roomId)) this.positions.delete(roomId);
  }
}

interface OpenProps {
  channel: Channel;
  /** The list of channels can't be read, so what it says about this one may be out of date. */
  stale: boolean;
  kept: Kept;
  announce(message: string): void;
  /** The host says that access ended. */
  onEnded(): void;
}

/**
 * One channel that is on this app's list. It lives as long as access to it does: when the channel is
 * lost, all this goes, and when it returns, everything is read and watched anew.
 */
function OpenChannel({ channel, stale, kept, announce, onEnded }: OpenProps) {
  const roomId = channel.id;
  const rooms = useRooms();
  const { spaceId, thread, message } = useInbox();
  const [revision, refresh] = useRevision();
  const [measure, narrow] = useNarrow();

  const [roots] = useLive(() => rereader((after) => rooms.readRoots(roomId, after)), revision);
  const [pending] = useLive(() => () => rooms.pending(roomId), revision);
  useNewMessages(roots.status === "ready" ? roots.value.items : undefined, announce);

  const ended = useEffectEvent(onEnded);
  useEffect(() => rooms.watch(roomId, { changed: refresh, ended: () => ended() }), [rooms, roomId, refresh]);

  // The service may refuse it before the host's list says so.
  const refused = roots.status === "ended";
  useEffect(() => {
    if (!refused) return;
    kept.forget(roomId);
    announce(COPY.unavailable);
  }, [refused, kept, roomId, announce]);

  // The host has these now, so the field that they were written in lets go of them.
  useEffect(() => {
    if (pending.status !== "ready") return;
    for (const { key, thread } of pending.value) {
      kept.drafts.handOver(roomId, thread ? threadPlace(thread) : CHANNEL_PLACE, key);
    }
  }, [pending, kept, roomId]);

  const sure = !stale && roots.status === "ready" && !roots.stale;
  const write = channel.right !== "rw" ? "no" : sure ? "yes" : "unsure";
  const conversation = useMemo<Conversation>(
    () => ({ rooms, roomId, drafts: kept.drafts, positions: kept.positionsIn(roomId), write, revision, refresh, announce }),
    [rooms, roomId, kept, write, revision, refresh, announce],
  );

  // Focus: into a thread that the reader opens here, and back to the control that opened it.
  const box = useRef<HTMLElement | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const lastThread = useRef<string | null>(null);
  const threadKey = thread && markKey(thread);
  useEffect(() => {
    if (threadKey) lastThread.current = threadKey;
  }, [threadKey]);
  const focus = useFocusFallback(() => {
    const el = box.current;
    if (!el) return null;
    return (!thread && lastThread.current && el.querySelector<HTMLElement>(`[data-thread="${CSS.escape(lastThread.current)}"]`)) || el.querySelector<HTMLElement>(thread ? ".thread h2" : "h2");
  });

  const go = (target: { thread?: Mark }) => rooms.navigate({ spaceId, roomId, ...target }).catch(() => announce(COPY.failed.unavailable));
  const openThread = (mark: Mark) => {
    setOpening(markKey(mark));
    void go({ thread: mark });
  };
  const setBox = useCallback((el: HTMLElement | null) => {
    box.current = el;
    return measure(el);
  }, [measure]);

  let content;
  if (refused) {
    content = <Unavailable />;
  } else if (roots.status === "failed") {
    content = <Failed code={roots.code} onAgain={refresh} />;
  } else if (roots.status !== "ready") {
    content = <Notice title={COPY.loading} />;
  } else {
    const { items } = roots.value;
    const unknownLink = !thread && message && !items.some((m) => sameMark(m.mark, message));
    const sends = pending.status === "ready" ? pending.value : [];
    content = unknownLink ? (
      <Notice title={COPY.unavailable}><button className="btn-ghost" onClick={() => go({})}>{COPY.goToChannel}</button></Notice>
    ) : (
      <>
        {!(narrow && thread) && (
          <div className="timeline" data-pane>
            <header className="pane-head"><h2 tabIndex={-1}><span aria-hidden="true"># </span>{channel.name}</h2></header>
            {(roots.stale || stale) && <p className="strip" role="status">{COPY.stale}</p>}
            <HistoryNote read={roots.value} />
            <Scroller place={CHANNEL_PLACE} label={COPY.messages} last={items.length ? markKey(items.at(-1)!.mark) : undefined}
              selected={thread ? undefined : message && markKey(message)} unread={firstUnread(items)}
              onShown={(shown) => rooms.markRootsRead(roomId, shown)}>
              {items.length === 0 && <p className="note">{COPY.quiet}</p>}
              <ol>
                {items.map((m) => (
                  <li key={markKey(m.mark)}>
                    <MessageItem message={m} selected={!thread && sameMark(m.mark, message)}>
                      {/* Without replies, there is a thread only for whoever can begin one. */}
                      {(m.summary.replies > 0 || (!m.removed && write !== "no")) && (
                        <ThreadButton root={m} open={sameMark(m.mark, thread)} onOpen={() => openThread(m.mark)} />
                      )}
                    </MessageItem>
                  </li>
                ))}
              </ol>
            </Scroller>
            <PendingSends sends={sends.filter((p) => !p.thread || !sameMark(p.thread, thread))} onOpen={openThread} />
            {write === "no" && <p className="note foot">{COPY.readOnly}</p>}
            <Composer place={CHANNEL_PLACE} label={COPY.newMessage} />
          </div>
        )}
        {thread && (
          <Thread key={threadKey} mark={thread} message={message} narrow={narrow} takeFocus={opening === threadKey}
            pending={sends.filter((p) => sameMark(p.thread, thread))} onClose={() => { setOpening(null); void go({}); }} />
        )}
      </>
    );
  }

  return (
    <ConversationContext value={conversation}>
      <div ref={setBox} className="room" data-narrow={narrow || undefined} {...focus}>{content}</div>
    </ConversationContext>
  );
}

function Unavailable() {
  return <Notice title={COPY.unavailable}><p className="note">{COPY.unavailableHint}</p></Notice>;
}

function Failed({ code, onAgain }: { code: RoomErrorCode | undefined; onAgain: () => void }) {
  return (
    <Notice title={code === "gone" ? COPY.historyLost : code === "unsupported" ? COPY.unsupported : COPY.loadFailed}>
      <button className="btn-ghost" onClick={onAgain}>{COPY.tryAgain}</button>
    </Notice>
  );
}

/** Everything of one account. When it changes, its drafts and positions go with it. */
function RoomOfAccount() {
  const { roomId } = useInbox();
  const rooms = useRooms();
  const [kept] = useState(() => new Kept());
  const { announcement, announce, retract } = useAnnounce();
  const [revision, refreshList] = useRevision();
  const [list, liveList] = useLive(() => () => rooms.list(), revision);
  useEffect(() => rooms.onList(refreshList), [rooms, refreshList]);

  // This app's own list says what it may show. The host may name a channel before the list has it, so
  // only a list that was asked for afterwards can say no. Once access has ended, only such a one can
  // say yes again.
  const [asked, setAsked] = useState({ roomId, after: 0, ended: false });
  if (asked.roomId !== roomId) setAsked({ roomId, after: liveList.begun, ended: false });
  useEffect(() => {
    // After an end, the host says when the list is another one. Asking at once could go round in circles.
    if (!asked.ended && liveList.begun === asked.after) void liveList.refresh();
  }, [liveList, asked]);

  const known = list.status === "ready" ? list.value.find((c) => c.id === roomId) : undefined;
  const answered = list.status === "ended" || (list.status === "ready" && list.read > asked.after);
  const open = known && (answered || !asked.ended) ? known : undefined;
  const closed = !!roomId && !open && (answered || asked.ended);
  useEffect(() => {
    if (closed) {
      kept.forget(roomId);
      announce(COPY.unavailable);
    } else retract(COPY.unavailable);
  }, [closed, kept, roomId, announce, retract]);

  // Also for channels that are not open: a lost one keeps no text here, whichever way it was lost.
  useEffect(() => {
    if (list.status === "ended") kept.keepOnly(new Set());
    else if (list.status === "ready" && !list.stale) kept.keepOnly(new Set(list.value.map((c) => c.id)));
  }, [list, kept]);

  const focus = useFocusFallback(() => document.querySelector<HTMLElement>("main h2"));
  let content;
  if (!roomId) content = <Notice title={COPY.pickAChannel} />;
  else if (open) {
    const onEnded = () => {
      kept.forget(roomId);
      setAsked({ roomId, after: liveList.begun, ended: true });
    };
    content = <OpenChannel key={`${roomId} ${asked.after}`} channel={open} stale={list.status === "ready" && list.stale} kept={kept} announce={announce} onEnded={onEnded} />;
  } else if (closed) content = <Unavailable />;
  else if (list.status === "failed" || (list.status === "ready" && list.stale)) content = <Failed code={list.status === "failed" ? list.code : undefined} onAgain={refreshList} />;
  else content = <Notice title={COPY.loading} />;

  return (
    <main {...focus}>
      {content}
      <LiveRegion {...announcement} />
    </main>
  );
}

/** `mainpane.spaces.room`: one channel, and a thread of it. */
export default function Room() {
  const rooms = useRooms();
  const { account } = useInbox();
  if (!rooms.supported) return <main><Notice title={COPY.unsupported} /></main>;
  if (account === null) return <main><Notice title={COPY.signedOut} /></main>;
  return <RoomOfAccount key={account} />;
}
