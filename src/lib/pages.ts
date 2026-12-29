// pages.ts — read a list of messages to its end, as it is now.
import { RoomError, type Mark, type Page } from "../rooms/port";

/**
 * All pages, from the first message on. An edit or a removal can change a message far behind the
 * last one, so a refresh reads from the start as well.
 *
 * `restarted`: a page answered `gone`, so what was read before it was thrown away and read again.
 * A second `gone` in one read rejects.
 */
export async function readAll<T extends { mark: Mark }>(read: (after?: Mark) => Promise<Page<T>>): Promise<{ items: T[]; restarted: boolean }> {
  for (const restarted of [false, true]) {
    const items: T[] = [];
    for (;;) {
      const page = await read(items.at(-1)?.mark);
      if ("gone" in page) break;
      items.push(...page.items);
      if (!page.more) return { items, restarted };
      // A page that promises more and brings nothing would be asked for again forever.
      if (page.items.length === 0) throw new RoomError("unavailable");
    }
  }
  throw new RoomError("gone");
}
