import { useRef, useState } from "react";
import { codeOf, explain } from "../lib/errors";
import type { RoomErrorCode } from "../rooms/port";

/** Runs one thing at a time: a second press while the first is on its way does nothing. */
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: string; code: RoomErrorCode | undefined } | null>(null);
  const run = async (act: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await act();
    } catch (e) {
      setFailure({ error: explain(e), code: codeOf(e) });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error: failure?.error, code: failure?.code, run };
}
