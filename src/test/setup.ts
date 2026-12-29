// Vitest setup: jest-dom matchers, a DOM cleanup after each test, and the width that jsdom has not.
import "@testing-library/jest-dom/vitest";
import { act, cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

const observers = new Set<() => void>();
let width = 1200;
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
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });

/** The width of the pane, now and for what renders next. */
export const setWidth = (px: number) => act(() => {
  width = px;
  observers.forEach((o) => o());
});

afterEach(() => {
  cleanup();
  width = 1200;
});
