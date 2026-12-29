import { useId } from "react";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useConversation } from "../lib/conversation";
import { REACTIONS, type Message, type Reaction } from "../rooms/port";

const SIGN: Record<Reaction, string> = { like: "👍", thanks: "🙏", eyes: "👀" };

/** The reactions given, and when `open` all that can be given. */
export default function Reactions({ message, open }: { message: Message; open: boolean }) {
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
          <button key={name} className="chip" aria-pressed={r?.mine ?? false} aria-describedby={open ? hint : undefined}
            disabled={busy || write !== "yes"} onClick={() => toggle(name, !r?.mine)}>
            <span aria-hidden="true">{SIGN[name]}</span> {COPY.reaction[name]}{r ? ` ${r.count}` : ""}
          </button>
        );
      })}
      {open && <p id={hint} className="note reaction-limits">{COPY.reactionLimits}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
