import { useId, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { codeOf } from "../lib/errors";
import type { Mark } from "../rooms/port";

interface Props {
  place: string;
  label: string;
  /** The message this answers. Without one, it is a new message to the channel. */
  re?: Mark;
  /** The thread is followed already, so there is nothing to offer. */
  following?: boolean;
}

export default function Composer({ place, label, re, following = false }: Props) {
  const { rooms, roomId, drafts, write, refresh, announce } = useConversation();
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(roomId, place));
  const [follow, setFollow] = useState(false);
  const { busy, error, run } = useAction();
  const id = useId();

  const send = () =>
    run(async () => {
      if (!draft?.body.trim() || write !== "yes") return;
      let mark: Mark;
      try {
        mark = await rooms.send(roomId, { body: draft.body, ...(re && { re }) }, draft.key);
      } catch (e) {
        if (codeOf(e) !== "unknownOutcome") throw e;
        // The host has the text now, and the list of pending sends shows it. If it doesn't, it stays here.
        const kept = await rooms.pending(roomId);
        if (!kept.some((p) => p.key === draft.key)) throw e;
        drafts.sent(roomId, place, draft.key);
        announce(COPY.outcomeUnknown);
        refresh();
        return;
      }
      drafts.sent(roomId, place, draft.key);
      setFollow(false);
      refresh();
      const failed = follow && !following && (await rooms.follow(roomId, re ?? mark, true).then(() => false, () => true));
      announce(failed ? COPY.followFailed : COPY.sent);
      if (follow) refresh();
    });

  const onKeyDown = (e: KeyboardEvent) => {
    // On a touch keyboard there is no Shift+Enter, so there Enter stays a new line.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia?.("(pointer: coarse)").matches) return;
    e.preventDefault();
    void send();
  };

  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={2} value={draft?.body ?? ""} readOnly={busy} onKeyDown={onKeyDown}
        aria-describedby={`${id}-status`} onChange={(e) => drafts.write(roomId, place, e.target.value)} />
      <p id={`${id}-status`} role="alert" className="error">{write === "unsure" ? COPY.cannotReach : error}</p>
      <div className="composer-foot">
        {!following && (
          <label className="check">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
            {COPY.followOnSend}
          </label>
        )}
        <button className="btn" disabled={busy || write !== "yes" || !draft?.body.trim()}>{busy ? COPY.sending : COPY.send}</button>
      </div>
    </form>
  );
}
