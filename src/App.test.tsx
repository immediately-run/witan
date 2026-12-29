import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { COPY } from "./data/copy";
import { REGION } from "./lib/regions";
import { demoWith, renderAt } from "./test/app";
import { host } from "./test/sdkDouble";
import App from "./App";

vi.mock("@immediately-run/sdk", async () => (await import("./test/sdkDouble")).sdkModule);

describe("App", () => {
  it("draws the channels at one region and the open channel at the other", async () => {
    const demo = demoWith();
    const panel = renderAt(REGION.channels, demo);
    expect(await screen.findByRole("button", { name: /release/ })).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
    panel.unmount();
    renderAt(REGION.room, demo);
    expect(await screen.findByRole("textbox", { name: COPY.newMessage })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("says that channels are unsupported until the platform has them", () => {
    for (const region of Object.values(REGION)) {
      host.region = region;
      const { unmount } = render(<App />);
      expect(screen.getByText(COPY.unsupported)).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      unmount();
    }
  });
});
