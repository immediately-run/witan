import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import type { PendingSend } from "../rooms/port";

function Pending({ send }: { send: PendingSend }) {
  const { rooms, roomId, write, refresh, announce } = useConversation();
  const { busy, error, run } = useAction();
  const act = (what: () => Promise<void>, done: string) =>
    run(async () => {
      await what();
      announce(done);
      refresh();
    });
  return (
    <li className="pending">
      <p className="pending-title">{COPY.outcomeUnknown}</p>
      <p className="body">{send.body}</p>
      <p className="note">{COPY.outcomeUnknownHint}</p>
      <p role="alert" className="error">{error}</p>
      <button className="btn-ghost" disabled={busy || write !== "yes"} onClick={() => act(() => rooms.retry(roomId, send.key), COPY.sent)}>{COPY.sendAgain}</button>
      <button className="btn-ghost" disabled={busy} onClick={() => act(() => rooms.discard(roomId, send.key), COPY.discarded)}>{COPY.discard}</button>
    </li>
  );
}

/** Sends whose outcome nobody knows, for one place. */
export default function PendingSends({ sends }: { sends: PendingSend[] }) {
  if (sends.length === 0) return null;
  return <ul className="pendings" aria-label={COPY.outcomeUnknown}>{sends.map((s) => <Pending key={s.key} send={s} />)}</ul>;
}
