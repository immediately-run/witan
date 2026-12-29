import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
/** What was on the screen is reported once nothing new has come into view for this long. */
export const REPORT_MS = 400;
/** And at the latest this long after the first of it, if the reader never rests. */
export const REPORT_MAX_MS = 2_000;

/** The messages whose end is in view. They are in order, so the first one is found by halving. */
function inView(box: HTMLElement): string[] {
  const all = box.querySelectorAll<HTMLElement>("[data-message]");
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
  const { rooms, positions } = useConversation();
  const [account] = useState(() => rooms.state().account);
  const hidden = useRegionHidden();
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const height = useRef(0);
  /** The link that the list was opened with; `undefined` until it was opened. */
  const openedAt = useRef<string | undefined>(undefined);
  const told = useRef(new Set<string>());
  const news = useRef(new Set<string>());
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Whether a person can be looking at it. A list in a frame that is not shown has no height. */
  const seen = () => !hidden && document.visibilityState === "visible" && box.current!.clientHeight > 0;
  const measure = () => {
    const el = box.current!;
    height.current = el.clientHeight;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
  };

  const report = useEffectEvent(() => {
    clearTimeout(timer.current);
    const keys = [...news.current];
    // What one account was shown, another one has not read.
    if (keys.length === 0 || rooms.state().account !== account) return;
    news.current.clear();
    // If the host didn't hear it, it is told again next time.
    onShown(keys.map(markOf)).catch(() => keys.forEach((key) => told.current.delete(key)));
  });
  const look = useEffectEvent(() => {
    if (!seen()) return;
    const more = inView(box.current!).filter((key) => !told.current.has(key));
    if (more.length === 0) return;
    if (news.current.size === 0) since.current = Date.now();
    more.forEach((key) => (told.current.add(key), news.current.add(key)));
    clearTimeout(timer.current);
    timer.current = setTimeout(report, Math.min(REPORT_MS, since.current + REPORT_MAX_MS - Date.now()));
  });

  /** Goes to where the list opens, or to another link. It waits until the list has a height. */
  const open = useEffectEvent(() => {
    const el = box.current!;
    if (el.clientHeight === 0 || openedAt.current === (selected ?? "")) return;
    const first = openedAt.current === undefined;
    openedAt.current = selected ?? "";
    const find = (key: string | undefined) => key && el.querySelector<HTMLElement>(`[data-message="${CSS.escape(key)}"]`);
    const topOf = (message: HTMLElement) => message.getBoundingClientRect().top - el.getBoundingClientRect().top;
    const linked = find(selected);
    if (linked) {
      el.scrollTop += topOf(linked) - Math.max(0, (el.clientHeight - linked.getBoundingClientRect().height) / 2);
    } else if (first) {
      const left = positions.get(place);
      const unreadOne = left === undefined ? find(unread) : null;
      if (left !== undefined) el.scrollTop = left;
      else if (unreadOne) el.scrollTop += topOf(unreadOne) - NEAR_PX;
      else el.scrollTop = el.scrollHeight;
    }
    measure();
  });
  useLayoutEffect(() => open(), [selected]);

  // Somebody comes back to it: what arrived meanwhile stays below, for them to scroll to.
  const comeBack = useEffectEvent(() => {
    if (!seen()) return;
    open();
    measure();
    look();
  });
  useLayoutEffect(() => {
    if (!hidden) comeBack();
  }, [hidden]);

  const stay = useEffectEvent(() => {
    if (atEnd.current && seen()) box.current!.scrollTop = box.current!.scrollHeight;
  });
  useLayoutEffect(() => stay(), [last]);

  // The list grows and shrinks with what stands below it, and with an on-screen keyboard.
  const resized = useEffectEvent(() => {
    const now = box.current!.clientHeight;
    if (now === height.current) return;
    if (height.current === 0 || now === 0) {
      height.current = now;
      return comeBack();
    }
    height.current = now;
    stay();
    look();
  });
  const scrolled = useEffectEvent(() => {
    if (box.current!.clientHeight === 0) return;
    measure();
    if (atEnd.current) positions.delete(place);
    else positions.set(place, box.current!.scrollTop);
    look();
  });
  useEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(() => resized());
    observer.observe(el);
    const onScroll = () => scrolled();
    el.addEventListener("scroll", onScroll);
    const onVisible = () => comeBack();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisible);
      // The reader leaves: what they saw until now counts. If access has ended, the host refuses it.
      report();
    };
  }, []);

  // After every render, since a message can come into view without a scroll.
  useEffect(() => look());

  return <div ref={box} className="scroller" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}
