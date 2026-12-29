import { useId, useSyncExternalStore, type KeyboardEvent } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { codeOf } from "../lib/errors";
import type { Mark } from "../rooms/port";
import Button from "./Button";

interface Props {
  place: string;
  label: string;
  /** The message this answers. Without one, it is a new message to the channel. */
  re?: Mark;
  /** Nothing new can be written here. A send without an answer still shows. */
  closed?: boolean;
  /** The thread is followed already, so there is nothing to offer. */
  following?: boolean;
}

export default function Composer({ place, label, re, closed = false, following = false }: Props) {
  const { rooms, roomId, drafts, write, refresh, announce } = useConversation();
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(roomId, place));
  const { error, run } = useAction();
  const id = useId();
  const sending = draft?.held === "sending";
  const unsure = draft?.held === "unsure";
  // Asking what became of a send needs no right to write: the service answers with the first receipt.
  const ready = !sending && !!draft?.body.trim() && (unsure || write === "yes");

  const send = () =>
    run(async () => {
      if (!draft || !ready) return;
      const { account } = rooms.state();
      let mark: Mark;
      drafts.hold(roomId, place, draft.key, "sending");
      try {
        mark = await rooms.send(roomId, { body: draft.body, ...(re && { re }) }, draft.key);
      } catch (e) {
        const code = codeOf(e);
        const noAnswer = code === undefined || code === "unknownOutcome";
        if (code === "conflict") {
          drafts.sent(roomId, place, draft.key);
          refresh();
          return announce(COPY.sentBefore);
        }
        // After a try without an answer, a refusal does not prove that the first one failed (R-MB-7).
        if (noAnswer || unsure) {
          drafts.hold(roomId, place, draft.key, "unsure");
          // If the host kept it, the list of pending sends has it, and it leaves this field.
          refresh();
          if (noAnswer) return announce(COPY.outcomeUnknown);
        } else drafts.release(roomId, place, draft.key);
        throw e;
      }
      drafts.sent(roomId, place, draft.key);
      // Somebody else may be signed in by now, and following is not theirs to have.
      if (rooms.state().account !== account) return;
      refresh();
      const wanted = draft.follow && !following;
      const failed = wanted && (await rooms.follow(roomId, re ?? mark, true).then(() => false, () => true));
      announce(failed ? COPY.followFailed : COPY.sent);
      if (wanted) refresh();
    });
  const discard = () => {
    drafts.drop(roomId, place);
    announce(COPY.discarded);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // On a touch keyboard there is no Shift+Enter, so there Enter stays a new line.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia?.("(pointer: coarse)").matches) return;
    e.preventDefault();
    void send();
  };

  if ((write === "no" || closed) && !draft?.held) return null;
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={2} value={draft?.body ?? ""} readOnly={!!draft?.held} onKeyDown={onKeyDown}
        aria-describedby={`${id}-status`} onChange={(e) => drafts.write(roomId, place, e.target.value)} />
      <div id={`${id}-status`}>
        {unsure && <p><strong>{COPY.outcomeUnknown}.</strong> <span className="note">{COPY.outcomeUnknownHint}</span></p>}
        <p role="alert" className="error">{write === "unsure" ? COPY.cannotReach : error}</p>
      </div>
      <div className="composer-foot">
        {!following && !unsure && (
          <label className="check">
            <input type="checkbox" checked={draft?.follow ?? false} onChange={(e) => drafts.setFollow(roomId, place, e.target.checked)} />
            {COPY.followOnSend}
          </label>
        )}
        {unsure && <Button type="button" className="btn-ghost" onClick={discard}>{COPY.discard}</Button>}
        <Button className="btn" off={!ready}>{sending ? COPY.sending : unsure ? COPY.sendAgain : COPY.send}</Button>
      </div>
    </form>
  );
}
