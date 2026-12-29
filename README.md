# Witan

Channels and threads in the Shared spaces of [immediately.run](https://immediately.run). Witan is
the app of the Spaces Inbox: one app bound at two regions, each with a component of its own
(`src/App.tsx`).

| Region | Component |
|---|---|
| `panel.spaces.inbox` | `src/regions/Channels.tsx`: the channels opened to this app, all or unread |
| `mainpane.spaces.room` | `src/regions/Room.tsx`: one channel and, beside it or in its place, one thread |
| none (plain `vite dev`) | both side by side |

The rules are in THREADED_CHAT_SPEC §4 and WORKBENCH_MODES_SPEC §9.

## Not connected yet

**The SDK has no channels yet** ([IR-340](https://github.com/immediately-run/hq/blob/main/tickets/IR-340.mdx)).
On the platform both regions say that channels are not available. Everything the app asks of the host
is one interface, `Rooms` in `src/rooms/port.ts`. When the SDK has channels, an adapter implements it
and becomes the default of `RoomsContext` in `src/rooms/context.ts`.

`npm run dev` and the tests use channels in memory (`src/rooms/demoRooms.ts`), which the platform never loads.

## What the app leaves to the host

- **Rights.** The app needs `room:read` and `room:write`, and the user opens each channel to it. The
  list of all channels, and the question about removing somebody else's message, are the host's.
- **Who can read a channel.** The host shows it, and refuses a message when somebody new can read it.
- **Uncertain sends.** The host keeps them. The app lists them, sends one again or discards it.
- **What was read.** The app says what it showed, and the host decides how far that reads.

Unsent text is kept for each account, channel, thread and edit, in memory only: a reload loses it.
The app loads no font, picture or script from the web, and shows messages and names as plain text.

## Develop

```sh
npm install
npm run dev
npm run verify   # lint, tests and build: the gate
```

| | |
|---|---|
| `src/lib/live.ts` | something read from the host, read again when it may have changed; answers that come after access ended are dropped |
| `src/lib/pages.ts` | reads all pages, and starts again when the history changed |
| `src/lib/drafts.ts` | unsent text and the key each text is sent under |
| `src/data/copy.ts` | every sentence the app shows |
