// Vitest setup: jest-dom matchers, a DOM cleanup after each test, and the layout that jsdom has not.
import "@testing-library/jest-dom/vitest";
import { act, cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

const observers = new Set<() => void>();
let width = 1200;
/** Every message is this high, and a list shows as many as its own height allows. */
export const MESSAGE_PX = 100;
const TALL = 100_000;
let height = TALL;
let tops = new WeakMap<Element, number>();

vi.stubGlobal("ResizeObserver", class {
  private readonly changed: () => void;
  constructor(changed: () => void) {
    this.changed = changed;
  }
  observe() {
    observers.add(this.changed);
  }
  disconnect() {
    observers.delete(this.changed);
  }
});

const isList = (el: Element) => el.classList.contains("scroller");
const messages = (el: Element) => [...el.querySelectorAll("[data-message]")];
const contentOf = (el: Element) => Math.max(messages(el).length * MESSAGE_PX, height);
const define = (name: string, get: (el: Element) => number, set?: (el: Element, v: number) => void) =>
  Object.defineProperty(HTMLElement.prototype, name, {
    configurable: true,
    get(this: Element) { return get(this); },
    set(this: Element, v: number) { set?.(this, v); },
  });
define("clientWidth", () => width);
define("clientHeight", (el) => (isList(el) ? height : 0));
define("scrollHeight", (el) => (isList(el) ? contentOf(el) : 0));
define("scrollTop", (el) => tops.get(el) ?? 0, (el, v) => {
  const top = Math.min(Math.max(0, v), contentOf(el) - height);
  if (top === (tops.get(el) ?? 0)) return;
  tops.set(el, top);
  queueMicrotask(() => el.dispatchEvent(new Event("scroll")));
});
HTMLElement.prototype.getBoundingClientRect = function () {
  if (isList(this)) return new DOMRect(0, 0, width, height);
  const list = this.closest(".scroller");
  if (!list) return new DOMRect();
  return new DOMRect(0, messages(list).indexOf(this) * MESSAGE_PX - list.scrollTop, width, MESSAGE_PX);
};

/** The width of the pane, now and for what renders next. */
export const setWidth = (px: number) => act(() => {
  width = px;
  observers.forEach((o) => o());
});
/** How many messages a list shows at once, now and for what renders next. A frame that is not shown has room for none. */
export const setRoomFor = (n: number) => act(() => {
  height = n * MESSAGE_PX;
  observers.forEach((o) => o());
});

afterEach(() => {
  cleanup();
  width = 1200;
  height = TALL;
  tops = new WeakMap();
});
