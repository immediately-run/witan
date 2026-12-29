import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useRegionHidden } from "@immediately-run/sdk";
import { useConversation } from "../lib/conversation";
import { markOf } from "../lib/marks";
import type { Mark } from "../rooms/port";

interface Props {
  /** The place whose scroll position this is. */
  place: string;
  label: string;
  /** The last message. When it changes, a reader at the end stays at the end. */
  last: string | undefined;
  /** The message to show first, if a link named one. */
  selected?: string;
  /** The first message the reader has not read. The list opens there. */
  unread?: string;
  /** These messages were on the screen, each up to its end. */
  onShown(marks: Mark[]): Promise<void>;
  children: ReactNode;
}

const NEAR_PX = 24;
const messagesIn = (box: HTMLElement) => box.querySelectorAll<HTMLElement>("[data-message]");

/** The messages whose end is in view. They are in order, so the first one is found by halving. */
function inView(box: HTMLElement): string[] {
  const all = messagesIn(box);
  const { top, bottom } = box.getBoundingClientRect();
  const endOf = (i: number) => all[i].getBoundingClientRect().bottom;
  let [from, to] = [0, all.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (endOf(middle) <= top) from = middle + 1;
    else to = middle;
  }
  const shown: string[] = [];
  // A pixel of rounding is no hidden message.
  for (let i = from; i < all.length && endOf(i) <= bottom + 1; i++) shown.push(all[i].dataset.message!);
  return shown;
}

/** A list of messages. It opens at the link, where the reader left it, at the first unread one, or at its end. */
export default function Scroller({ place, label, last, selected, unread, onShown, children }: Props) {
  const { positions } = useConversation();
  const hidden = useRegionHidden();
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const told = useRef(new Set<string>());

  const tell = () => {
    const el = box.current;
    if (!el || el.clientHeight === 0 || hidden || document.visibilityState !== "visible") return;
    const news = inView(el).filter((key) => !told.current.has(key));
    if (news.length === 0) return;
    news.forEach((key) => told.current.add(key));
    // If the host didn't hear it, it is told again next time.
    onShown(news.map(markOf)).catch(() => news.forEach((key) => told.current.delete(key)));
  };
  const measure = () => {
    const el = box.current!;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
  };

  const opened = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const el = box.current!;
    const find = (key: string | undefined) => key && el.querySelector<HTMLElement>(`[data-message="${CSS.escape(key)}"]`);
    const linked = find(selected);
    const first = opened.current === undefined;
    opened.current = selected ?? "";
    if (linked) {
      const r = linked.getBoundingClientRect();
      el.scrollTop += r.top - el.getBoundingClientRect().top - Math.max(0, (el.clientHeight - r.height) / 2);
    } else if (first) {
      const left = positions.get(place);
      const news = left === undefined ? find(unread) : null;
      if (left !== undefined) el.scrollTop = left;
      else if (news) el.scrollTop += news.getBoundingClientRect().top - el.getBoundingClientRect().top - NEAR_PX;
      else el.scrollTop = el.scrollHeight;
    }
    measure();
    // What is unread only matters when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, positions, selected]);

  useLayoutEffect(() => {
    if (atEnd.current) box.current!.scrollTop = box.current!.scrollHeight;
  }, [last]);

  // After every render, since a message can come into view without a scroll.
  useEffect(() => {
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  });

  const onScroll = () => {
    measure();
    if (atEnd.current) positions.delete(place);
    else positions.set(place, box.current!.scrollTop);
    tell();
  };

  return <div ref={box} className="scroller" role="region" aria-label={label} tabIndex={0} onScroll={onScroll}>{children}</div>;
}
