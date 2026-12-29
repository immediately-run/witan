import { useSyncExternalStore } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { CHANNEL_PLACE, threadPlace } from "../lib/drafts";
import type { Mark, PendingSend } from "../rooms/port";
import Button from "./Button";

interface Props {
  sends: PendingSend[];
  /** Shows the thread that a reply belongs to. Absent where that thread is open. */
  onOpen?(thread: Mark): void;
}

function Pending({ send, onOpen }: { send: PendingSend; onOpen?: (thread: Mark) => void }) {
  const { rooms, roomId, drafts, write, refresh, announce } = useConversation();
  const { busy, error, run } = useAction(COPY.sendFailed);
  const place = send.thread ? threadPlace(send.thread) : CHANNEL_PLACE;
  const free = useSyncExternalStore(drafts.subscribe, () => !drafts.get(roomId, place)?.body);
  const { thread } = send;

  const again = () =>
    run(async () => {
      await rooms.retry(roomId, send.key);
      announce(COPY.sent);
      refresh();
    });
  const discard = (rewrite: boolean) =>
    run(async () => {
      await rooms.discard(roomId, send.key);
      if (rewrite) drafts.write(roomId, place, send.body);
      announce(rewrite ? COPY.moved : COPY.discarded);
      refresh();
      if (rewrite && thread) onOpen?.(thread);
    });

  return (
    <li className="pending">
      <p className="pending-title">{COPY.outcomeUnknown}{thread && onOpen && ` · ${COPY.replyInThread}`}</p>
      <p className="body">{send.body}</p>
      <p className="note">{COPY.outcomeUnknownHint}</p>
      <p role="alert" className="error">{error}</p>
      {/* Reading is enough: the service gives the first receipt again, or refuses what it never stored. */}
      <Button className="btn-ghost" off={busy} onClick={again}>{COPY.sendAgain}</Button>
      {/* The same bytes may be refused for good, for one because the audience grew. */}
      {error && free && write !== "no" && <Button className="btn-ghost" off={busy} title={COPY.moveHint} onClick={() => discard(true)}>{COPY.move}</Button>}
      <Button className="btn-ghost" off={busy} onClick={() => discard(false)}>{COPY.discard}</Button>
      {thread && onOpen && <Button className="link" onClick={() => onOpen(thread)}>{COPY.goToThread}</Button>}
    </li>
  );
}

/** Sends whose outcome nobody knows. They stand between the messages and the field, always in view. */
export default function PendingSends({ sends, onOpen }: Props) {
  if (sends.length === 0) return null;
  return <ul className="pendings" aria-label={COPY.outcomeUnknown}>{sends.map((s) => <Pending key={s.key} send={s} onOpen={onOpen} />)}</ul>;
}
