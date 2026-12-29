import { useEffect, useState } from "react";
import LiveRegion from "../components/LiveRegion";
import Notice from "../components/Notice";
import { COPY } from "../data/copy";
import { useAction } from "../hooks/useAction";
import { useLive } from "../hooks/useLive";
import { useRevision } from "../hooks/useRevision";
import type { Channel } from "../rooms/port";
import { useInbox, useRooms } from "../rooms/context";
import "./Channels.css";

function List() {
  const rooms = useRooms();
  const { spaceId, roomId } = useInbox();
  const [revision, refresh] = useRevision();
  useEffect(() => rooms.onList(refresh), [rooms, refresh]);
  const [state] = useLive(() => () => rooms.list(), revision);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { error, run } = useAction();

  if (state.status === "loading") return <Notice title={COPY.loading} />;
  if (state.status === "ended") return <Notice title={COPY.noChannels}><p className="note">{COPY.noChannelsHint}</p></Notice>;
  if (state.status === "failed") {
    if (state.code === "unsupported") return <Notice title={COPY.unsupported} />;
    return <Notice title={COPY.loadFailed}><button className="btn-ghost" onClick={refresh}>{COPY.tryAgain}</button></Notice>;
  }

  const here = state.value.filter((c) => !spaceId || c.space.id === spaceId);
  if (here.length === 0) return <Notice title={COPY.noChannels}><p className="note">{COPY.noChannelsHint}</p></Notice>;

  // The channel that is open stays in the list of unread ones: opening it is what reads it.
  const shown = here.filter((c) => !onlyUnread || c.unread || c.id === roomId);
  const spaces = new Map<string, Channel[]>();
  for (const c of shown) spaces.set(c.space.id, [...(spaces.get(c.space.id) ?? []), c]);

  return (
    <>
      {state.stale && <p className="strip" role="status">{COPY.stale}</p>}
      <div className="filter" role="group" aria-label={COPY.show}>
        <button aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>{COPY.all}</button>
        <button aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>{COPY.unread}</button>
      </div>
      {shown.length === 0 && <p className="note">{COPY.nothingUnread}</p>}
      {[...spaces].map(([id, channels]) => (
        <section key={id} aria-label={channels[0].space.name}>
          {!spaceId && <h3>{channels[0].space.name}</h3>}
          <ul>
            {channels.map((c) => (
              <li key={c.id}>
                <button className="channel" aria-current={c.id === roomId ? "page" : undefined}
                  onClick={() => run(() => rooms.navigate({ spaceId: c.space.id, roomId: c.id }))}>
                  <span className="channel-name"><span aria-hidden="true"># </span>{c.name}</span>
                  {c.unread && <span className="badge">{COPY.unread}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <LiveRegion message={error ?? ""} sequence={0} />
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** `panel.spaces.inbox`: the channels opened to this app. The host draws the list of all channels. */
export default function Channels() {
  const rooms = useRooms();
  const { account } = useInbox();
  return (
    <nav className="channels" aria-label={COPY.channels}>
      <h2>{COPY.channels}</h2>
      {!rooms.supported ? <Notice title={COPY.unsupported} /> : account === null ? <Notice title={COPY.signedOut} /> : <List key={account} />}
    </nav>
  );
}
