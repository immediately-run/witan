import { describe, expect, it, vi } from "vitest";
import type { Mark, Page } from "../rooms/port";
import { readAll, rereader } from "./pages";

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

describe("rereader", () => {
  const page = (...items: { mark: Mark }[]): Page<{ mark: Mark }> => ({ items, more: false });

  it("takes new messages as news, and a lost or replaced one as another history", async () => {
    const reread = rereader(scripted(page(at(1)), page(at(1), at(2)), page(at(1)), page({ mark: { position: 1, id: "other" } }), page({ mark: { position: 1, id: "other" } })));
    const restarted = [];
    for (let i = 0; i < 5; i++) restarted.push((await reread()).restarted);
    expect(restarted).toEqual([false, false, true, true, false]);
  });
});
