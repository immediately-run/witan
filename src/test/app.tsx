// Renders the app at one region against channels in memory.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { RoomsContext } from "../rooms/context";
import { createDemoRooms } from "../rooms/demoRooms";
import { host } from "./sdkDouble";

export type Demo = ReturnType<typeof createDemoRooms>;

export function demoWith(options?: Parameters<typeof createDemoRooms>[0]): Demo {
  const demo = createDemoRooms(options);
  demo.control.addRoom({ id: "r1", name: "release" });
  demo.control.setState({ spaceId: "s1", roomId: "r1" });
  return demo;
}

export function renderAt(region: string | null, demo: Demo) {
  host.region = region;
  const user = userEvent.setup();
  return { user, ...render(<RoomsContext value={demo.rooms}><App /></RoomsContext>) };
}

/** The message with this text, as the whole of its article. */
export const messageOf = async (text: string) => (await screen.findByText(text, { selector: ".body" })).closest("article")!;

/** Something that ends when the test says so. */
export function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { open, opened };
}
