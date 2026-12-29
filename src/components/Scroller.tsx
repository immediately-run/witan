import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useConversation } from "../lib/conversation";

interface Props {
  /** The place whose scroll position this is. */
  place: string;
  label: string;
  /** The last message. When it changes, a reader at the end stays at the end. */
  last: string | undefined;
  /** The message to show first, if a link named one. */
  selected?: string;
  /** The reader has seen the end of the list. */
  onEnd(): void;
  children: ReactNode;
}

const NEAR_PX = 24;

/** A list of messages that opens at its end, or where the reader left it. */
export default function Scroller({ place, label, last, selected, onEnd, children }: Props) {
  const { positions } = useConversation();
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const seen = useRef<string | undefined>(undefined);

  const reachedEnd = () => {
    if (!atEnd.current || !last || seen.current === last || document.visibilityState !== "visible") return;
    seen.current = last;
    onEnd();
  };

  useLayoutEffect(() => {
    const el = box.current!;
    const target = selected && el.querySelector(`[data-message="${CSS.escape(selected)}"]`);
    const left = positions.get(place);
    if (target) target.scrollIntoView?.({ block: "center" });
    else el.scrollTop = left ?? el.scrollHeight;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
  }, [place, positions, selected]);

  useLayoutEffect(() => {
    if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight;
  }, [last]);

  useEffect(() => {
    reachedEnd();
    document.addEventListener("visibilitychange", reachedEnd);
    return () => document.removeEventListener("visibilitychange", reachedEnd);
  });

  const onScroll = () => {
    const el = box.current!;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
    if (atEnd.current) positions.delete(place);
    else positions.set(place, el.scrollTop);
    reachedEnd();
  };

  return <div ref={box} className="scroller" role="region" aria-label={label} tabIndex={0} onScroll={onScroll}>{children}</div>;
}
