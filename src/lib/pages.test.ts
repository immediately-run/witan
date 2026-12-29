import { describe, expect, it, vi } from "vitest";
import type { Mark, Page } from "../rooms/port";
import { readAll } from "./pages";

const at = (position: number) => ({ mark: { position, id: `m${position}` } });
const scripted = (...pages: Page<{ mark: Mark }>[]) => {
  const read = vi.fn<(after?: Mark) => Promise<Page<{ mark: Mark }>>>();
  pages.forEach((p) => read.mockResolvedValueOnce(p));
  return read;
};

describe("readAll", () => {
  it("follows the last mark of each page to the end", async () => {
    const read = scripted({ items: [at(1), at(4)], more: true }, { items: [at(9)], more: false });
    await expect(readAll(read)).resolves.toEqual({ items: [at(1), at(4), at(9)], restarted: false });
    expect(read.mock.calls).toEqual([[undefined], [at(4).mark]]);
  });

  it("starts again after `gone`, and keeps nothing it read before", async () => {
    const read = scripted({ items: [at(1)], more: true }, { gone: true }, { items: [at(2)], more: false });
    await expect(readAll(read)).resolves.toEqual({ items: [at(2)], restarted: true });
    expect(read.mock.calls[2]).toEqual([undefined]);
  });

  it("gives up after a second `gone`, and on an empty page that promises more", async () => {
    await expect(readAll(scripted({ gone: true }, { gone: true }))).rejects.toMatchObject({ code: "gone" });
    await expect(readAll(scripted({ items: [], more: true }))).rejects.toMatchObject({ code: "unavailable" });
  });
});
