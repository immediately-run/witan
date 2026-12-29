import { describe, expect, it, vi } from "vitest";
import { CHANNEL_PLACE, Drafts, editPlace, threadPlace } from "./drafts";

const mark = { position: 3, id: "a" };

describe("Drafts", () => {
  it("keeps one text for each channel and place", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "to the channel");
    drafts.write("r1", threadPlace(mark), "to the thread");
    drafts.write("r1", threadPlace({ ...mark, id: "b" }), "same position, another message");
    drafts.write("r1", editPlace(mark), "an edit");
    drafts.write("r2", CHANNEL_PLACE, "elsewhere");
    expect(drafts.get("r1", CHANNEL_PLACE)?.body).toBe("to the channel");
    expect(drafts.get("r1", threadPlace(mark))?.body).toBe("to the thread");
    expect(drafts.get("r1", editPlace(mark))?.body).toBe("an edit");
    expect(drafts.get("r2", CHANNEL_PLACE)?.body).toBe("elsewhere");
  });

  it("keeps the key as long as the text stays, and gives another text another key", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    const { key } = drafts.get("r1", CHANNEL_PLACE)!;
    drafts.write("r1", CHANNEL_PLACE, "one");
    expect(drafts.get("r1", CHANNEL_PLACE)!.key).toBe(key);
    drafts.write("r1", CHANNEL_PLACE, "two");
    expect(drafts.get("r1", CHANNEL_PLACE)!.key).not.toBe(key);
  });

  it("drops a sent text, but not what was written over it", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    const { key } = drafts.get("r1", CHANNEL_PLACE)!;
    drafts.write("r1", CHANNEL_PLACE, "two");
    drafts.sent("r1", CHANNEL_PLACE, key);
    expect(drafts.get("r1", CHANNEL_PLACE)?.body).toBe("two");
    drafts.sent("r1", CHANNEL_PLACE, drafts.get("r1", CHANNEL_PLACE)!.key);
    expect(drafts.get("r1", CHANNEL_PLACE)).toBeUndefined();
  });

  it("tells an emptied text from none, so that an edit can start from nothing", () => {
    const drafts = new Drafts();
    drafts.write("r1", editPlace(mark), "");
    expect(drafts.get("r1", editPlace(mark))?.body).toBe("");
    drafts.drop("r1", editPlace(mark));
    expect(drafts.get("r1", editPlace(mark))).toBeUndefined();
  });

  it("locks a text whose send has no answer, and gives it back after a certain refusal", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    const { key } = drafts.get("r1", CHANNEL_PLACE)!;
    drafts.hold("r1", CHANNEL_PLACE, key, "unsure");
    drafts.write("r1", CHANNEL_PLACE, "one!");
    expect(drafts.get("r1", CHANNEL_PLACE)).toMatchObject({ body: "one", key });
    drafts.release("r1", CHANNEL_PLACE, key);
    drafts.write("r1", CHANNEL_PLACE, "one!");
    expect(drafts.get("r1", CHANNEL_PLACE)!.body).toBe("one!");
    expect(drafts.get("r1", CHANNEL_PLACE)!.key).not.toBe(key);
  });

  it("hands an unanswered send over to the host, and remembers once that its thread is wanted", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    drafts.setFollow("r1", CHANNEL_PLACE, true);
    const { key } = drafts.get("r1", CHANNEL_PLACE)!;
    drafts.handOver("r1", CHANNEL_PLACE, key);
    expect(drafts.get("r1", CHANNEL_PLACE)?.body).toBe("one");
    drafts.hold("r1", CHANNEL_PLACE, key, "unsure");
    drafts.handOver("r1", CHANNEL_PLACE, key);
    expect(drafts.get("r1", CHANNEL_PLACE)).toBeUndefined();
    expect([drafts.takeFollow(key), drafts.takeFollow(key)]).toEqual([true, false]);
  });

  it("keeps only the channels that the reader still has", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    drafts.write("r2", CHANNEL_PLACE, "two");
    drafts.keepOnly(new Set(["r2", "r3"]));
    expect(drafts.get("r1", CHANNEL_PLACE)).toBeUndefined();
    expect(drafts.get("r2", CHANNEL_PLACE)?.body).toBe("two");
  });

  it("forgets a channel whole, and tells whoever shows it", () => {
    const drafts = new Drafts();
    drafts.write("r1", CHANNEL_PLACE, "one");
    drafts.write("r1", threadPlace(mark), "two");
    drafts.write("r2", CHANNEL_PLACE, "three");
    const listener = vi.fn();
    drafts.subscribe(listener);
    drafts.forgetRoom("r1");
    expect(listener).toHaveBeenCalledOnce();
    expect(drafts.get("r1", threadPlace(mark))).toBeUndefined();
    expect(drafts.get("r2", CHANNEL_PLACE)?.body).toBe("three");
  });
});
