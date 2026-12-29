import { useEffect, useRef } from "react";
import { COPY } from "../data/copy";
import type { Message } from "../rooms/port";

/** Says, politely, that somebody else wrote. What was there at first is not news. */
export function useNewMessages(items: Message[] | undefined, announce: (message: string) => void) {
  const known = useRef<number | null>(null);
  useEffect(() => {
    if (!items) return;
    const before = known.current;
    known.current = items.at(-1)?.mark.position ?? 0;
    if (before !== null && items.some((m) => m.mark.position > before && !m.mine && !m.removed)) announce(COPY.newMessages);
  }, [items, announce]);
}
