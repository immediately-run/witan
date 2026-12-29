import { useRef, useState } from "react";
import { explain } from "../lib/errors";
import type { RoomErrorCode } from "../rooms/port";

/** Runs one thing at a time: a second press while the first is on its way does nothing. `instead`: see `explain`. */
export function useAction(instead?: Partial<Record<RoomErrorCode, string>>) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (act: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await act();
    } catch (e) {
      setError(explain(e, instead));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error, run };
}
