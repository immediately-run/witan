import { useSyncExternalStore } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { CHANNEL_PLACE, threadPlace } from "../lib/drafts";
import { codeOf } from "../lib/errors";
import type { Mark, PendingSend, RoomErrorCode } from "../rooms/port";
import Button from "./Button";

interface Props {
  sends: PendingSend[];
  /** Shows the thread that a reply belongs to. Absent where that thread is open. */
  onOpen?(thread: Mark): void;
}

/** The same bytes under the same key are refused every time for these, so sending again is no way out. */
const REFUSED: ReadonlySet<RoomErrorCode> = new Set(["audienceChanged", "gone", "tooLarge", "invalid"]);

function Pending({ send, onOpen }: { send: PendingSend; onOpen?: (thread: Mark) => void }) {
  const { rooms, roomId, drafts, write, refresh, announce } = useConversation();
  const { busy, error, code, run } = useAction();
  const place = send.thread ? threadPlace(send.thread) : CHANNEL_PLACE;
  const free = useSyncExternalStore(drafts.subscribe, () => !drafts.get(roomId, place)?.body);
  const { thread } = send;

  const again = () =>
    run(async () => {
      const { account } = rooms.state();
      try {
        const mark = await rooms.retry(roomId, send.key);
        if (rooms.state().account !== account) return;
        const failed = drafts.takeFollow(send.key) && (await rooms.follow(roomId, thread ?? mark, true).then(() => false, () => true));
        announce(failed ? COPY.followFailed : COPY.sent);
      } catch (e) {
        if (codeOf(e) !== "conflict") throw e;
        await rooms.discard(roomId, send.key);
        announce(COPY.sentBefore);
      }
      refresh();
    });
  const discard = () =>
    run(async () => {
      await rooms.discard(roomId, send.key);
      announce(COPY.discarded);
      refresh();
    });
  /** Into the field first, so that the text is in one place or in both, and never in none. */
  const move = () =>
    run(async () => {
      if (drafts.get(roomId, place)?.body) return;
      drafts.write(roomId, place, send.body);
      const { key } = drafts.get(roomId, place)!;
      try {
        await rooms.discard(roomId, send.key);
      } catch (e) {
        drafts.sent(roomId, place, key);
        throw e;
      }
      announce(COPY.moved);
      refresh();
      if (thread) onOpen?.(thread);
    });
  const movable = code !== undefined && REFUSED.has(code) && free && write !== "no";

  return (
    <li className="pending">
      <p className="pending-title">{COPY.outcomeUnknown}{thread && onOpen && ` · ${COPY.replyInThread}`}</p>
      <p className="body">{send.body}</p>
      <p className="note">{movable ? COPY.moveHint : COPY.outcomeUnknownHint}</p>
      <p role="alert" className="error">{error}</p>
      {/* Reading is enough: the service gives the first receipt again, or refuses what it never stored. */}
      <Button className="btn-ghost" off={busy} onClick={again}>{COPY.sendAgain}</Button>
      {movable && <Button className="btn-ghost" off={busy} onClick={move}>{COPY.move}</Button>}
      <Button className="btn-ghost" off={busy} onClick={discard}>{COPY.discard}</Button>
      {thread && onOpen && <Button className="link" onClick={() => onOpen(thread)}>{COPY.goToThread}</Button>}
    </li>
  );
}

/** Sends whose outcome nobody knows. They stand between the messages and the field, always in view. */
export default function PendingSends({ sends, onOpen }: Props) {
  if (sends.length === 0) return null;
  return <ul className="pendings" aria-label={COPY.outcomeUnknown}>{sends.map((s) => <Pending key={s.key} send={s} onOpen={onOpen} />)}</ul>;
}
