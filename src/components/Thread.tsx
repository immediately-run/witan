import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useLive } from "../hooks/useLive";
import { useNewMessages } from "../hooks/useNewMessages";
import { useConversation } from "../lib/conversation";
import { threadPlace } from "../lib/drafts";
import { firstUnread, markKey, sameMark } from "../lib/marks";
import { rereader } from "../lib/pages";
import type { Mark, PendingSend, Root } from "../rooms/port";
import Button from "./Button";
import Composer from "./Composer";
import HistoryNote from "./HistoryNote";
import MessageItem from "./MessageItem";
import Notice from "./Notice";
import PendingSends from "./PendingSends";
import Scroller from "./Scroller";

interface Props {
  mark: Mark;
  /** The message a link named. It must be in this thread, or the link shows nothing. */
  message?: Mark;
  narrow: boolean;
  pending: PendingSend[];
  /** The reader opened it here just now, so focus moves into it. */
  takeFocus: boolean;
  onClose(): void;
}

function Follow({ root }: { root: Root }) {
  const { rooms, roomId, refresh } = useConversation();
  const { busy, error, run } = useAction();
  const toggle = () =>
    run(async () => {
      await rooms.follow(roomId, root.mark, !root.following);
      refresh();
    });
  return (
    <>
      <Button className="btn-ghost" aria-pressed={root.following} title={COPY.followHint} off={busy} onClick={toggle}>{root.following ? COPY.following : COPY.follow}</Button>
      {error && <span role="alert" className="error">{error}</span>}
    </>
  );
}

export default function Thread({ mark, message, narrow, pending, takeFocus, onClose }: Props) {
  const { rooms, roomId, revision, refresh, announce } = useConversation();
  const [state] = useLive(() => {
    let root: Root | undefined;
    const read = rereader(async (after) => {
      const page = await rooms.readThread(roomId, mark, after);
      if (!("gone" in page)) root = page.root;
      return page;
    });
    return async () => ({ ...(await read()), root });
  }, revision);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (takeFocus) heading.current?.focus();
    // Only when it opens: later on, focus is the reader's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = state.status === "ready" ? state.value : undefined;
  useNewMessages(value?.items, announce);

  const { root, items = [] } = value ?? {};
  const linked = !message || sameMark(message, mark) || items.some((m) => sameMark(m.mark, message));
  // Its first message is not there, or is no first message: the link leads nowhere.
  const dead = state.status === "ended" || (state.status === "failed" && (state.code === "gone" || state.code === "invalid")) || (value && (!root || !linked));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
    e.stopPropagation();
    onClose();
  };

  return (
    <section className="thread" data-pane aria-label={COPY.thread} onKeyDown={onKeyDown}>
      <header className="pane-head">
        <button className="btn-ghost" onClick={onClose}>{narrow ? COPY.back : COPY.close}</button>
        <h2 ref={heading} tabIndex={-1}>{COPY.thread}</h2>
        {root && !dead && <Follow root={root} />}
      </header>
      {dead ? <Notice title={COPY.unavailable} />
        : state.status === "loading" ? <Notice title={COPY.loading} />
        : state.status === "failed" ? <Notice title={COPY.loadFailed}><button className="btn-ghost" onClick={refresh}>{COPY.tryAgain}</button></Notice>
        : root && (
          <>
            {state.status === "ready" && state.stale && <p className="strip" role="status">{COPY.stale}</p>}
            <HistoryNote read={value} />
            <Scroller place={threadPlace(mark)} label={COPY.threadMessages} last={markKey(items.at(-1)?.mark ?? mark)}
              selected={message && markKey(message)} unread={firstUnread(items)}
              onShown={async (shown) => {
                const replies = shown.filter((m) => !sameMark(m, mark));
                if (replies.length > 0) await rooms.markThreadRead(roomId, mark, replies);
              }}>
              <MessageItem message={root} selected={sameMark(root.mark, message)} />
              {items.length === 0 ? <p className="note rule">{COPY.noReplies}</p> : (
                <>
                  <p className="note rule">{COPY.replies(root.summary.replies)}</p>
                  <ol>{items.map((m) => <li key={markKey(m.mark)}><MessageItem message={m} selected={sameMark(m.mark, message)} /></li>)}</ol>
                </>
              )}
            </Scroller>
            <PendingSends sends={pending} />
            {root.removed && <p className="note foot">{COPY.threadClosed}</p>}
            <Composer place={threadPlace(mark)} label={COPY.replyInThread} re={mark} closed={root.removed} following={root.following} />
          </>
        )}
    </section>
  );
}
