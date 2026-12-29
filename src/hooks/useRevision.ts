import { useCallback, useEffect, useState } from "react";
import { useRegionHidden } from "@immediately-run/sdk";

/** How long a visible view goes without checking, if no notice comes (R-TC-8: at most 30 s). */
export const CHECK_MS = 30_000;

/** A number that goes up whenever everything has to be read again, and a way to raise it. */
export function useRevision(): [number, () => void] {
  const [revision, setRevision] = useState(0);
  const raise = useCallback(() => setRevision((n) => n + 1), []);
  const hidden = useRegionHidden();

  useEffect(() => {
    if (hidden) return;
    const whenVisible = () => {
      if (document.visibilityState === "visible") raise();
    };
    const timer = setInterval(whenVisible, CHECK_MS);
    window.addEventListener("focus", whenVisible);
    window.addEventListener("online", whenVisible);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", whenVisible);
      window.removeEventListener("online", whenVisible);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [hidden, raise]);

  return [revision, raise];
}
