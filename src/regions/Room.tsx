import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { CHANNEL_PLACE, Drafts } from "../lib/drafts";
import { markKey, sameMark } from "../lib/marks";
import { readAll } from "../lib/pages";
import { useInbox, useRooms } from "../rooms/context";
import type { Mark, Root } from "../rooms/port";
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

interface Kept {
  drafts: Drafts;
  /** Scroll positions, by channel and place. */
  positions: Map<string, Map<string, number>>;
}

/** One channel. Its key is the channel, so nothing of one is ever shown in another. */
function OpenChannel({ roomId, kept }: { roomId: string; kept: Kept }) {
  const rooms = useRooms();
  const { spaceId, thread, message } = useInbox();
  const [revision, refresh] = useRevision();
  const { announcement, announce } = useAnnounce();
  const [measure, narrow] = useNarrow();

  const [list] = useLive(() => rooms.list(), revision);
  const [roots, liveRoots] = useLive(() => readAll((after) => rooms.readRoots(roomId, after)), revision);
  const [pending, livePending] = useLive(() => rooms.pending(roomId), revision);
  useNewMessages(roots.status === "ready" ? roots.value.items : undefined, announce);

  useEffect(() => rooms.onList(refresh), [rooms, refresh]);
  useEffect(
    () => rooms.watch(roomId, {
      changed: refresh,
      ended() {
        liveRoots.end();
        livePending.end();
      },
    }),
    [rooms, roomId, refresh, liveRoots, livePending],
  );
  const ended = roots.status === "ended";
  useEffect(() => {
    if (!ended) return;
    kept.drafts.forgetRoom(roomId);
    kept.positions.delete(roomId);
  }, [ended, kept, roomId]);

  const known = list.status === "ready" ? list.value.find((c) => c.id === roomId) : undefined;
  const sure = list.status === "ready" && !list.stale && roots.status === "ready" && !roots.stale;
  const write = known?.right !== "rw" ? "no" : sure ? "yes" : "unsure";
  const conversation = useMemo<Conversation>(() => {
    const positions = kept.positions.get(roomId) ?? new Map<string, number>();
    kept.positions.set(roomId, positions);
    return { rooms, roomId, drafts: kept.drafts, positions, write, revision, refresh, announce };
  }, [rooms, roomId, kept, write, revision, refresh, announce]);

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
    if (thread) return el.querySelector<HTMLElement>(".thread h2");
    return (lastThread.current && el.querySelector<HTMLElement>(`[data-thread="${CSS.escape(lastThread.current)}"]`)) || el.querySelector<HTMLElement>("h2");
  });

  const go = (target: { thread?: Mark }) => rooms.navigate({ spaceId, roomId, ...target }).catch(() => announce(COPY.failed.unavailable));
  const setBox = useCallback((el: HTMLElement | null) => {
    box.current = el;
    return measure(el);
  }, [measure]);

  let content;
  if (roots.status === "ended") {
    content = <Notice title={COPY.unavailable}><p className="note">{COPY.unavailableHint}</p></Notice>;
  } else if (roots.status === "failed") {
    content = <Notice title={roots.code === "gone" ? COPY.historyLost : roots.code === "unsupported" ? COPY.unsupported : COPY.loadFailed}><button className="btn-ghost" onClick={refresh}>{COPY.tryAgain}</button></Notice>;
  } else if (roots.status === "loading" || list.status === "loading") {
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
          <div className="timeline">
            <header className="pane-head"><h2 tabIndex={-1}>{known ? <><span aria-hidden="true"># </span>{known.name}</> : COPY.archivedName}</h2></header>
            {(roots.stale || (list.status === "ready" && list.stale)) && <p className="strip" role="status">{COPY.stale}</p>}
            <HistoryNote read={roots.value} />
            <Scroller place={CHANNEL_PLACE} label={COPY.messages} last={items.length ? markKey(items.at(-1)!.mark) : undefined}
              selected={thread ? undefined : message && markKey(message)} onEnd={() => void rooms.markRootsRead(roomId).catch(() => {})}>
              {items.length === 0 && <p className="note">{COPY.quiet}</p>}
              <ol>
                {items.map((m) => (
                  <li key={markKey(m.mark)}>
                    <MessageItem message={m} selected={!thread && sameMark(m.mark, message)}>
                      {/* A removed message without replies has no thread to open. */}
                      {(!m.removed || m.summary.replies > 0) && (
                        <ThreadButton root={m} open={sameMark(m.mark, thread)} onOpen={() => { setOpening(markKey(m.mark)); void go({ thread: m.mark }); }} />
                      )}
                    </MessageItem>
                  </li>
                ))}
              </ol>
              <PendingSends sends={sends.filter((p) => !p.thread)} />
            </Scroller>
            {known?.right === "rw" ? <Composer place={CHANNEL_PLACE} label={COPY.newMessage} />
              : list.status === "ready" && <p className="note foot">{known ? COPY.readOnly : COPY.archived}</p>}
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
      <main ref={setBox} className="room" data-narrow={narrow || undefined} {...focus}>
        {content}
        <LiveRegion {...announcement} />
      </main>
    </ConversationContext>
  );
}

/** Everything of one account. When it changes, its drafts and positions go with it. */
function RoomOfAccount() {
  const { roomId } = useInbox();
  const [kept] = useState<Kept>(() => ({ drafts: new Drafts(), positions: new Map() }));
  return roomId ? <OpenChannel key={roomId} roomId={roomId} kept={kept} /> : <main className="room"><Notice title={COPY.pickAChannel} /></main>;
}

/** `mainpane.spaces.room`: one channel, and a thread of it. */
export default function Room() {
  const rooms = useRooms();
  const { account } = useInbox();
  if (!rooms.supported) return <main className="room"><Notice title={COPY.unsupported} /></main>;
  if (account === null) return <main className="room"><Notice title={COPY.signedOut} /></main>;
  return <RoomOfAccount key={account} />;
}
