import { useEffect, useState, useSyncExternalStore } from "react";
import { Live, type LiveState } from "../lib/live";

/**
 * Reads now and whenever `revision` changes. What to read is fixed for the life of the component:
 * give it a `key` that names the account, the channel and the thread.
 */
export function useLive<T>(load: () => Promise<T>, revision: number): [LiveState<T>, Live<T>] {
  const [live] = useState(() => new Live(load));
  useEffect(() => () => live.stop(), [live]);
  useEffect(() => void live.refresh(), [live, revision]);
  return [useSyncExternalStore(live.subscribe, live.snapshot), live];
}
