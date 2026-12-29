import { useState } from "react";
import { COPY } from "../data/copy";

/** Says that the history changed while it was read. It stays until the reader has seen it. */
export default function HistoryNote({ read }: { read: { restarted: boolean } | undefined }) {
  const [noted, setNoted] = useState<object | undefined>(undefined);
  const [shown, setShown] = useState(false);
  if (read?.restarted && read !== noted) {
    setNoted(read);
    setShown(true);
  }
  if (!shown) return null;
  return (
    <div className="strip" role="status">
      {COPY.historyChanged} <button className="link" onClick={() => setShown(false)}>{COPY.dismiss}</button>
    </div>
  );
}
