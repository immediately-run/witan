import { useCallback, useState } from "react";

/** Below this width a thread takes the place of the channel's messages. */
export const NARROW_PX = 720;

/** Whether the element that gets `ref` is narrow. The width of the pane counts, not that of the device. */
export function useNarrow(): [(el: HTMLElement | null) => (() => void) | undefined, boolean] {
  const [narrow, setNarrow] = useState(false);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = () => {
      // A frame that the host hides has no width, and that says nothing about the layout.
      if (el.clientWidth > 0) setNarrow(el.clientWidth < NARROW_PX);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, narrow];
}
