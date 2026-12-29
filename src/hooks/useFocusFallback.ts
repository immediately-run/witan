import { useLayoutEffect, useRef, type FocusEvent } from "react";

/**
 * Keeps keyboard focus in a section when the control that holds it goes away (R-IX-1).
 * Spread the handlers on the section. Focus goes to the message the control was in, if that is still
 * there, or else to the field of the pane that it was in, and otherwise to what `fallback` says. A reader who has already moved on, to another control
 * or another frame, is left alone: that blur has cleared `held`.
 */
export function useFocusFallback(fallback: () => HTMLElement | null | undefined) {
  const held = useRef<{ control: Element; message: HTMLElement | null; pane: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    if (!held.current || held.current.control.isConnected) return;
    const { message, pane } = held.current;
    held.current = null;
    const near = message?.isConnected ? message : pane?.isConnected ? (pane.querySelector<HTMLElement>(":scope > .composer textarea") ?? pane.querySelector("h2")) : null;
    (near ?? fallback())?.focus();
  });
  return {
    onFocus: ({ target }: FocusEvent) => {
      held.current = { control: target, message: target.closest<HTMLElement>("[data-message]"), pane: target.closest<HTMLElement>("[data-pane]") };
    },
    onBlur: () => { held.current = null; },
  };
}
