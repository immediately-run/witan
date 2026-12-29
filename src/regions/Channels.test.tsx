import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { COPY } from "../data/copy";
import { REGION } from "../lib/regions";
import { RoomError } from "../rooms/port";
import { createDemoRooms } from "../rooms/demoRooms";
import { demoWith, renderAt } from "../test/app";

vi.mock("@immediately-run/sdk", async () => (await import("../test/sdkDouble")).sdkModule);

describe("the list of channels", () => {
  it("goes to a channel, and says which one is open", async () => {
    const demo = demoWith();
    demo.control.addRoom({ id: "r2", name: "design" });
    const { user } = renderAt(REGION.channels, demo);
    expect(await screen.findByRole("button", { name: /release/ })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("button", { name: /design/ }));
    expect(demo.rooms.state()).toMatchObject({ spaceId: "s1", roomId: "r2" });
    expect(screen.getByRole("button", { name: /design/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /release/ })).not.toHaveAttribute("aria-current");
  });

  it("shows only the space of the route, and all spaces by name without one", async () => {
    const demo = demoWith();
    demo.control.addRoom({ id: "r2", name: "news", space: { id: "s2", name: "Company" } });
    renderAt(REGION.channels, demo);
    await screen.findByRole("button", { name: /release/ });
    expect(screen.queryByRole("button", { name: /news/ })).not.toBeInTheDocument();
    act(() => demo.control.setState({ spaceId: undefined, roomId: undefined }));
    expect(screen.getByRole("button", { name: /news/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Company" })).toBeInTheDocument();
  });

  it("marks unread in words and filters by it", async () => {
    const demo = demoWith();
    demo.control.addRoom({ id: "r2", name: "design" });
    demo.control.addRoom({ id: "r3", name: "random" });
    const { user } = renderAt(REGION.channels, demo);
    await screen.findByRole("button", { name: /design/ });
    act(() => void demo.control.post("r2", "Ben", "news"));
    const unread = await screen.findByRole("button", { name: /design.*Unread/ });
    await user.click(screen.getByRole("button", { name: COPY.unread }));
    expect(unread).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /random/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: COPY.all }));
    expect(screen.getByRole("button", { name: /random/ })).toBeInTheDocument();
  });

  it("has a sentence of its own for no channels, signed out, a failure and stale", async () => {
    const none = renderAt(REGION.channels, createDemoRooms());
    expect(await screen.findByText(COPY.noChannels)).toBeInTheDocument();
    none.unmount();

    const demo = demoWith();
    demo.control.failNext("list", new RoomError("unavailable"));
    const { user } = renderAt(REGION.channels, demo);
    await user.click(await screen.findByRole("button", { name: COPY.tryAgain }));
    expect(await screen.findByRole("button", { name: /release/ })).toBeInTheDocument();

    demo.control.failNext("list", new RoomError("unavailable"));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText(COPY.stale)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /release/ })).toBeInTheDocument();

    act(() => demo.control.setState({ account: null }));
    expect(screen.getByText(COPY.signedOut)).toBeInTheDocument();
    expect(screen.queryByText(/release/)).not.toBeInTheDocument();
  });

  it("drops a channel as soon as access to it ends", async () => {
    const demo = demoWith();
    renderAt(REGION.channels, demo);
    await screen.findByRole("button", { name: /release/ });
    act(() => demo.control.setRight("r1", null));
    await waitFor(() => expect(screen.queryByText(/release/)).not.toBeInTheDocument());
  });
});
