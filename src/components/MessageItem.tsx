import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { isoOf, timeOf } from "../lib/display";
import { editPlace } from "../lib/drafts";
import { markKey, sameMark } from "../lib/marks";
import type { Message } from "../rooms/port";
import Button from "./Button";
import Reactions from "./Reactions";

function Editor({ message, onClose }: { message: Message; onClose: () => void }) {
  const { rooms, roomId, drafts, write, refresh, announce } = useConversation();
  const place = editPlace(message.mark);
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(roomId, place));
  const { busy, error, run } = useAction();
  const id = useId();
  const body = draft?.body ?? message.body;
  const current = message.revision ?? message.mark;
  const [opened] = useState(current);
  // The reader edits the version they saw. A newer one is replaced only when they say so.
  const changed = body !== message.body && !sameMark(draft?.base ?? opened, current);
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => field.current?.focus(), []);

  const save = () =>
    run(async () => {
      if (!draft?.body.trim() || body === message.body || write !== "yes") return;
      // Over another revision it is another edit, so the key names the revision too.
      await rooms.edit(roomId, message.mark, { expected: current, body }, `${draft.key}.${current.position}`).catch((e) => {
        refresh();
        throw e;
      });
      drafts.sent(roomId, place, draft.key);
      announce(COPY.saved);
      refresh();
      onClose();
    });
  const cancel = () => {
    drafts.drop(roomId, place);
    onClose();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
    e.stopPropagation();
    cancel();
  };

  return (
    <form className="composer" onKeyDown={onKeyDown} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label htmlFor={id}>{COPY.editLabel}</label>
      <textarea ref={field} id={id} rows={3} value={body} readOnly={busy} onChange={(e) => drafts.write(roomId, place, e.target.value, opened)} />
      <p role="alert" className="error">{changed ? COPY.editedMeanwhile : error}</p>
      <div className="composer-foot">
        <button type="button" className="btn-ghost" onClick={cancel}>{COPY.cancel}</button>
        <Button className="btn" off={busy || write !== "yes" || !body.trim() || body === message.body}>{changed ? COPY.saveOver : COPY.save}</Button>
      </div>
    </form>
  );
}

function RemoveQuestion({ message, onClose }: { message: Message; onClose: () => void }) {
  const { rooms, roomId, refresh, announce } = useConversation();
  const { busy, error, run } = useAction();
  const first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => first.current?.focus(), []);
  const remove = () =>
    run(async () => {
      await rooms.remove(roomId, message.mark);
      announce(COPY.removeDone);
      refresh();
      onClose();
    });
  return (
    <div className="question" role="group" aria-label={COPY.remove} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <p>{COPY.removeQuestion}</p>
      <p role="alert" className="error">{error}</p>
      <button ref={first} className="btn-ghost" onClick={onClose}>{COPY.cancel}</button>
      <Button className="btn-ghost danger" off={busy} onClick={remove}>{COPY.remove}</Button>
    </div>
  );
}

interface Props {
  message: Message;
  /** The link the reader followed names this message. */
  selected: boolean;
  /** What a root adds: the way to its thread. */
  children?: ReactNode;
}

/** One message. Everything in it that a person wrote is shown as text and never read as markup. */
export default function MessageItem({ message, selected, children }: Props) {
  const { rooms, roomId, write, refresh, announce } = useConversation();
  const [reacting, setReacting] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [asking, ask] = [useAction(), message.removable === "ask"];
  const actions = useRef<HTMLDivElement>(null);
  const item = useRef<HTMLElement>(null);
  const opened = useRef<"edit" | "remove" | null>(null);

  // The control that closed the editor or the question is gone, so focus goes back to where it opened.
  useLayoutEffect(() => {
    if (mode !== "view") {
      opened.current = mode;
      return;
    }
    const from = opened.current;
    opened.current = null;
    if (from && document.activeElement === document.body) {
      (actions.current?.querySelector<HTMLElement>(`[data-act="${from}"]`) ?? item.current)?.focus();
    }
  }, [mode]);

  const askHost = () =>
    asking.run(async () => {
      await rooms.remove(roomId, message.mark);
      announce(COPY.removeDone);
      refresh();
    });

  const head = (
    <header className="message-head">
      <span className="author">{message.from.name}</span>
      {message.from.agent && <span className="agent">{COPY.agent}</span>}
      <time dateTime={isoOf(message.ts)}>{timeOf(message.ts)}</time>
      {message.revision && !message.removed && <span>{COPY.edited}</span>}
    </header>
  );
  const shared = { ref: item, tabIndex: -1, className: "message", "data-message": markKey(message.mark), "aria-current": selected || undefined };

  if (message.removed) {
    return <article {...shared}>{head}<p className="body removed">{COPY.removed}</p>{children && <div className="actions">{children}</div>}</article>;
  }
  return (
    <article {...shared}>
      {head}
      <p className="body">{message.body}</p>
      <Reactions message={message} open={reacting && write !== "no"} onOpen={() => setReacting(true)} />
      {mode === "edit" && <Editor message={message} onClose={() => setMode("view")} />}
      {mode === "remove" && <RemoveQuestion message={message} onClose={() => setMode("view")} />}
      <div className="actions" ref={actions}>
        {children}
        {write !== "no" && <button className="link" aria-expanded={reacting} onClick={() => setReacting(!reacting)}>{COPY.react}</button>}
        {mode === "view" && message.editable && write !== "no" && <button className="link" data-act="edit" onClick={() => setMode("edit")}>{COPY.edit}</button>}
        {mode === "view" && message.removable && (
          <Button className="link" data-act="remove" off={asking.busy} onClick={ask ? askHost : () => setMode("remove")}>{ask ? COPY.removeAsk : COPY.remove}</Button>
        )}
      </div>
      {asking.error && <p role="alert" className="error">{asking.error}</p>}
    </article>
  );
}
