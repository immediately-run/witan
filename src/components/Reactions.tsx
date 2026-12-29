import { useId } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { REACTIONS, type Message, type Reaction } from "../rooms/port";
import Button from "./Button";

const SIGN: Record<Reaction, string> = { like: "👍", thanks: "🙏", eyes: "👀" };

/**
 * The reactions given, and when `open` all that can be given, with what the reader has to know first
 * (R-TC-5). A reaction that is not the reader's own yet therefore opens this before it is given.
 */
export default function Reactions({ message, open, onOpen }: { message: Message; open: boolean; onOpen: () => void }) {
  const { rooms, roomId, write, refresh } = useConversation();
  const { busy, error, run } = useAction();
  const hint = useId();
  const given = message.reactions ?? [];
  const names = open ? REACTIONS : given.map((r) => r.name);

  const toggle = (name: Reaction, present: boolean) =>
    run(async () => {
      await rooms.react(roomId, message.mark, name, present, crypto.randomUUID());
      refresh();
    });

  if (names.length === 0) return null;
  return (
    <div className="reactions" role="group" aria-label={COPY.react}>
      {names.map((name) => {
        const r = given.find((g) => g.name === name);
        return (
          <Button key={name} className="chip" aria-pressed={r?.mine ?? false} aria-describedby={open ? hint : undefined}
            off={busy || write !== "yes"} onClick={() => (open || r?.mine ? toggle(name, !r?.mine) : onOpen())}>
            <span aria-hidden="true">{SIGN[name]}</span> {COPY.reaction[name]}{r ? ` ${r.count}` : ""}
          </Button>
        );
      })}
      {open && <p id={hint} className="note reaction-limits">{COPY.reactionLimits}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
