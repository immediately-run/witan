import { useLayoutEffect, useRef, type FocusEvent } from "react";

/**
 * Keeps keyboard focus in a section when the control that holds it goes away (R-IX-1).
 * Spread the handlers on the section. Focus goes to the message the control was in, if that is still
 * there, and otherwise to what `fallback` says. A reader who has already moved on, to another control
 * or another frame, is left alone: that blur has cleared `held`.
 */
export function useFocusFallback(fallback: () => HTMLElement | null | undefined) {
  const held = useRef<{ control: Element; message: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    if (!held.current || held.current.control.isConnected) return;
    const { message } = held.current;
    held.current = null;
    (message?.isConnected ? message : fallback())?.focus();
  });
  return {
    onFocus: (e: FocusEvent) => { held.current = { control: e.target, message: e.target.closest<HTMLElement>("[data-message]") }; },
    onBlur: () => { held.current = null; },
  };
}
