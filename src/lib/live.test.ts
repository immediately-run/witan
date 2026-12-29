import { describe, expect, it, vi } from "vitest";
import { RoomError } from "../rooms/port";
import { Live } from "./live";

const deferred = () => {
  const answers: { resolve(v: string): void; reject(e: unknown): void }[] = [];
  const load = vi.fn(() => new Promise<string>((resolve, reject) => answers.push({ resolve, reject })));
  return { answers, live: new Live(load), load };
};
const settle = () => new Promise((r) => setTimeout(r));

describe("Live", () => {
  it("reads once more when asked during a read, however often it was asked", async () => {
    const { answers, live, load } = deferred();
    void live.refresh();
    void live.refresh();
    void live.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    answers[0].resolve("old");
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    answers[1].resolve("new");
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(live.snapshot()).toEqual({ status: "ready", value: "new", stale: false, read: 2 });
  });

  it("throws away an answer that comes after access ended", async () => {
    const { answers, live } = deferred();
    void live.refresh();
    live.end();
    answers[0].resolve("secret");
    await settle();
    expect(live.snapshot()).toEqual({ status: "ended" });
  });

  it("keeps the last value as stale when a read fails, and none after `forbidden` or `gone`", async () => {
    const load = vi.fn<() => Promise<string>>();
    const live = new Live(load);
    load.mockResolvedValueOnce("a");
    await live.refresh();
    load.mockRejectedValueOnce(new RoomError("unavailable"));
    await live.refresh();
    expect(live.snapshot()).toEqual({ status: "ready", value: "a", stale: true, read: 1 });
    load.mockRejectedValueOnce(new RoomError("gone"));
    await live.refresh();
    expect(live.snapshot()).toEqual({ status: "failed", code: "gone" });
    load.mockRejectedValueOnce(new RoomError("forbidden"));
    await live.refresh();
    expect(live.snapshot()).toEqual({ status: "ended" });
    // Unreachable is no answer about access: it stays ended until a read succeeds.
    load.mockRejectedValueOnce(new RoomError("unavailable"));
    await live.refresh();
    expect(live.snapshot()).toEqual({ status: "ended" });
    load.mockResolvedValueOnce("b");
    await live.refresh();
    expect(live.snapshot()).toMatchObject({ status: "ready", value: "b" });
  });

  it("reads again after it was stopped during a read", async () => {
    const { answers, live } = deferred();
    void live.refresh();
    live.stop();
    void live.refresh();
    answers[0].resolve("of the first");
    answers[1].resolve("of the second");
    await settle();
    expect(live.snapshot()).toMatchObject({ value: "of the second" });
  });
});
