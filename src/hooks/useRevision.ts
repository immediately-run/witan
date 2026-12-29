import { useCallback, useEffect, useState } from "react";
import { onRegionVisibilityChange } from "@immediately-run/sdk";

/** How long a visible view goes without checking, if no notice comes (R-TC-8: at most 30 s). */
export const CHECK_MS = 30_000;

/** A number that goes up whenever something has to be read again, and a way to raise it. */
export function useRevision(): [number, () => void] {
  const [revision, setRevision] = useState(0);
  const raise = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    // The host keeps this frame while it shows something else, and the document does not notice.
    let hidden = false;
    const whenVisible = () => {
      if (!hidden && document.visibilityState === "visible") raise();
    };
    const stop = onRegionVisibilityChange((now) => {
      const back = hidden && !now;
      hidden = now;
      if (back) whenVisible();
    });
    const timer = setInterval(whenVisible, CHECK_MS);
    window.addEventListener("focus", whenVisible);
    window.addEventListener("online", whenVisible);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      stop();
      clearInterval(timer);
      window.removeEventListener("focus", whenVisible);
      window.removeEventListener("online", whenVisible);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [raise]);

  return [revision, raise];
}
