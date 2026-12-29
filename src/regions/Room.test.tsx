import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COPY } from "../data/copy";
import { CHECK_MS } from "../hooks/useRevision";
import { REGION } from "../lib/regions";
import { ME } from "../rooms/demoRooms";
import { RoomError, type Mark } from "../rooms/port";
import { host } from "../test/sdkDouble";
import { demoWith, gate, messageOf, renderAt, type Demo } from "../test/app";
import { setWidth } from "../test/setup";

vi.mock("@immediately-run/sdk", async () => (await import("../test/sdkDouble")).sdkModule);

let demo: Demo;
let root: Mark;
beforeEach(() => {
  demo = demoWith();
  root = demo.control.post("r1", "Ben", "The build is up.");
});
const open = () => renderAt(REGION.room, demo);
const timeline = () => screen.getByRole("region", { name: COPY.messages });
const thread = () => screen.findByRole("region", { name: COPY.thread });
const channelBox = () => screen.findByRole("textbox", { name: COPY.newMessage });
const replyBox = () => screen.findByRole("textbox", { name: COPY.replyInThread });
const threadPane = () => document.querySelector<HTMLElement>("section.thread");

describe("a channel", () => {
  it("lists roots in order with their threads summed up, and never a reply", async () => {
    demo.control.post("r1", "Ada", "A reply.", root);
    demo.control.post("r1", "Cleo", "Another subject.");
    open();
    const first = await messageOf("The build is up.");
    expect(within(first).getByRole("button", { name: /1 reply · Ada/ })).toBeInTheDocument();
    expect([...document.querySelectorAll(".timeline .body")].map((b) => b.textContent)).toEqual(["The build is up.", "Another subject."]);
    expect(screen.queryByText("A reply.")).not.toBeInTheDocument();
  });

  it("shows markup, links and names as the text they are", async () => {
    const evil = '<img src=x onerror="alert(1)"> https://example.com/a **b**';
    demo.control.post("r1", "<b>Ben</b>", evil);
    open();
    const message = await messageOf(evil);
    expect(within(message).getByText("<b>Ben</b>")).toBeInTheDocument();
    expect(message.querySelector("img, a, b, strong")).toBeNull();
  });

  it("marks an agent by the host's word and not by its name", async () => {
    demo.control.post("r1", "agent Triage", "I am one, says my name.");
    demo.control.post("r1", "Triage", "Found two.", undefined, true);
    open();
    expect(within(await messageOf("Found two.")).getByText(COPY.agent)).toBeInTheDocument();
    expect(within(await messageOf("I am one, says my name.")).queryByText(COPY.agent)).not.toBeInTheDocument();
  });

  it("sends once, however often Send is pressed, and empties the field", async () => {
    const { user } = open();
    const box = await channelBox();
    const wait = gate();
    const sent = vi.spyOn(demo.rooms, "send");
    demo.control.next("send", async (run) => (await wait.opened, run()));
    await user.type(box, "Hello");
    const send = screen.getByRole("button", { name: COPY.send });
    fireEvent.click(send);
    fireEvent.click(send);
    fireEvent.keyDown(box, { key: "Enter" });
    act(() => wait.open());
    await messageOf("Hello");
    expect(sent).toHaveBeenCalledOnce();
    expect(demo.control.bodies("r1")).toEqual(["The build is up.", "Hello"]);
    expect(box).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent(COPY.sent);
  });

  it("sends with Enter, and keeps Shift+Enter and an unfinished composition for the text", async () => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "one{Shift>}{Enter}{/Shift}two");
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(demo.control.bodies("r1")).toHaveLength(1);
    await user.type(box, "{Enter}");
    await waitFor(() => expect(demo.control.bodies("r1")).toEqual(["The build is up.", "one\ntwo"]));
  });

  it("keeps the text and says why when a message is refused, also when the audience grew", async () => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "Between us");
    demo.control.failNext("send", new RoomError("audienceChanged"));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    expect(await screen.findByText(COPY.failed.audienceChanged)).toBeInTheDocument();
    expect(box).toHaveValue("Between us");
    demo.control.failNext("send", new RoomError("quotaExceeded", 12));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    expect(await screen.findByText(COPY.failed.tooFast(12))).toBeInTheDocument();
    expect(demo.control.bodies("r1")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: COPY.send }));
    await messageOf("Between us");
  });

  it.each([true, false])("lists a send without a receipt, and sending it again gives one message (stored: %s)", async (stored) => {
    const { user } = open();
    const box = await channelBox();
    demo.control.loseReceipt("r1", stored);
    await user.type(box, "Maybe");
    await user.click(screen.getByRole("button", { name: COPY.send }));
    const pending = await screen.findByRole("list", { name: COPY.outcomeUnknown });
    expect(pending).toHaveTextContent("Maybe");
    expect(box).toHaveValue("");
    await user.click(within(pending).getByRole("button", { name: COPY.sendAgain }));
    await waitFor(() => expect(screen.queryByRole("list", { name: COPY.outcomeUnknown })).not.toBeInTheDocument());
    expect(demo.control.bodies("r1").filter((b) => b === "Maybe")).toHaveLength(1);
  });

  it("forgets a pending send when the reader discards it", async () => {
    const { user } = open();
    const box = await channelBox();
    demo.control.loseReceipt("r1", false);
    await user.type(box, "Never mind{Enter}");
    await user.click(await screen.findByRole("button", { name: COPY.discard }));
    await waitFor(() => expect(screen.queryByText("Never mind")).not.toBeInTheDocument());
    expect(demo.control.bodies("r1")).toHaveLength(1);
  });

  it("offers to follow on sending, off by default", async () => {
    const { user } = open();
    const box = await channelBox();
    const follow = screen.getByRole("checkbox", { name: COPY.followOnSend });
    expect(follow).not.toBeChecked();
    await user.type(box, "Plain{Enter}");
    await messageOf("Plain");
    await user.click(follow);
    await user.type(box, "Followed{Enter}");
    await messageOf("Followed");
    await waitFor(() => expect(follow).not.toBeChecked());
    const page = await demo.rooms.readRoots("r1");
    expect("items" in page && page.items.map((m) => m.following)).toEqual([false, false, true]);
  });

  it("says so when it is quiet, read-only or archived, and offers no composer where nobody can write", async () => {
    demo.control.addRoom({ id: "r2", name: "empty" });
    demo.control.setState({ roomId: "r2" });
    open();
    expect(await screen.findByText(COPY.quiet)).toBeInTheDocument();
    act(() => demo.control.setState({ roomId: "r1" }));
    await channelBox();
    act(() => demo.control.setRight("r1", "r"));
    expect(await screen.findByText(COPY.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    act(() => demo.control.archive("r1"));
    expect(await screen.findByText(COPY.archived)).toBeInTheDocument();
    expect(screen.getByText("The build is up.")).toBeInTheDocument();
  });

  it("keeps the text but does not send while the channel can't be reached", async () => {
    const { user } = open();
    await user.type(await channelBox(), "Later");
    demo.control.failNext("readRoots", new RoomError("unavailable"));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText(COPY.stale)).toBeInTheDocument();
    expect(screen.getByText(COPY.cannotReach)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COPY.send })).toBeDisabled();
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.getByRole("button", { name: COPY.send })).toBeEnabled());
    expect(await channelBox()).toHaveValue("Later");
  });

  it("clears everything when access ends, and shows no answer that was on its way", async () => {
    const { user } = open();
    await user.type(await channelBox(), "My draft");
    const wait = gate();
    demo.control.next("readRoots", async (run) => {
      const answer = run();
      await wait.opened;
      return answer;
    });
    act(() => void window.dispatchEvent(new Event("focus")));
    act(() => demo.control.setRight("r1", null));
    expect(screen.getByText(COPY.unavailable)).toBeInTheDocument();
    await act(async () => wait.open());
    expect(screen.queryByText("The build is up.")).not.toBeInTheDocument();
    act(() => demo.control.setRight("r1", "rw"));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await channelBox()).toHaveValue("");
  });

  it("reads all pages, and reads again from the start when the history changed", async () => {
    demo = demoWith({ pageSize: 2 });
    for (const n of [1, 2, 3, 4, 5]) demo.control.post("r1", "Ben", `Message ${n}`);
    open();
    await messageOf("Message 5");
    expect(document.querySelectorAll(".timeline article")).toHaveLength(5);
    demo.control.next("readRoots", (run) => run());
    demo.control.next("readRoots", () => ({ gone: true }));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText(COPY.historyChanged)).toBeInTheDocument();
    expect(document.querySelectorAll(".timeline article")).toHaveLength(5);
    // It stays through later reads, until the reader has seen it.
    act(() => void demo.control.post("r1", "Ben", "Message 6"));
    await messageOf("Message 6");
    fireEvent.click(screen.getByRole("button", { name: COPY.dismiss }));
    expect(screen.queryByText(COPY.historyChanged)).not.toBeInTheDocument();
  });

  it("checks again every 30 seconds without a notice, and announces what others wrote", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      demo.rooms.watch = () => () => {};
      demo.rooms.onList = () => () => {};
      open();
      await channelBox();
      demo.control.post("r1", "Ada", "Unannounced");
      await act(() => vi.advanceTimersByTimeAsync(CHECK_MS));
      await messageOf("Unannounced");
      expect(screen.getByRole("status")).toHaveTextContent(COPY.newMessages);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not check while the host has its region hidden", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    host.hidden = true;
    // Only the clock could make it read again.
    demo.rooms.watch = () => () => {};
    demo.rooms.onList = () => () => {};
    try {
      open();
      await channelBox();
      const read = vi.spyOn(demo.rooms, "readRoots");
      await act(() => vi.advanceTimersByTimeAsync(2 * CHECK_MS));
      expect(read).not.toHaveBeenCalled();
    } finally {
      host.hidden = false;
      vi.useRealTimers();
    }
  });

  it("keeps the text of a send without a receipt if the host did not keep it", async () => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "Only here");
    demo.control.failNext("send", new RoomError("unknownOutcome"));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    expect(await screen.findByText(COPY.failed.unknownOutcome)).toBeInTheDocument();
    expect(box).toHaveValue("Only here");
  });

  it("marks the roots read, but no reply", async () => {
    demo.control.post("r1", "Ada", "A reply.", root);
    await demo.rooms.follow("r1", root, true);
    open();
    const button = await screen.findByRole("button", { name: new RegExp(COPY.newReplies) });
    fireEvent.click(button);
    await thread();
    await waitFor(async () => expect((await demo.rooms.list())[0].unread).toBe(false));
    await waitFor(() => expect(screen.queryByText(COPY.newReplies)).not.toBeInTheDocument());
  });
});

describe("a message", () => {
  it("is edited over the revision the reader saw, and an edit in between is not lost", async () => {
    const mine = demo.control.post("r1", ME, "Frist");
    const { user } = open();
    await user.click(within(await messageOf("Frist")).getByRole("button", { name: COPY.edit }));
    const box = screen.getByRole("textbox", { name: COPY.editLabel });
    expect(box).toHaveFocus();
    await user.clear(box);
    await user.type(box, "First");
    // The other edit is stored before this frame hears of it.
    demo.control.next("edit", (run) => {
      demo.control.rewrite("r1", mine, "From my phone");
      return run();
    });
    await user.click(screen.getByRole("button", { name: COPY.save }));
    expect(await screen.findByText(COPY.failed.conflict)).toBeInTheDocument();
    const now = await messageOf("From my phone");
    expect(box).toHaveValue("First");
    await user.click(within(now).getByRole("button", { name: COPY.save }));
    const saved = await messageOf("First");
    expect(within(saved).getByText(COPY.edited)).toBeInTheDocument();
    await waitFor(() => expect(within(saved).queryByRole("textbox")).not.toBeInTheDocument());
  });

  it("offers Edit only for what this app sent", async () => {
    open();
    expect(within(await messageOf("The build is up.")).queryByRole("button", { name: COPY.edit })).not.toBeInTheDocument();
  });

  it("asks before it erases the reader's own message, and Escape answers no", async () => {
    demo.control.post("r1", ME, "Oops");
    const { user } = open();
    const message = await messageOf("Oops");
    await user.click(within(message).getByRole("button", { name: COPY.remove }));
    expect(within(message).getByText(COPY.removeQuestion)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(within(message).getByRole("button", { name: COPY.remove })).toHaveFocus();
    expect(demo.control.bodies("r1")).toContain("Oops");
    await user.click(within(message).getByRole("button", { name: COPY.remove }));
    await user.click(within(message).getByRole("button", { name: COPY.remove }));
    expect(await screen.findByText(COPY.removed)).toBeInTheDocument();
    expect(demo.control.bodies("r1")).not.toContain("Oops");
  });

  it("leaves the question about somebody else's message to the host", async () => {
    const { user } = open();
    const message = await messageOf("The build is up.");
    demo.control.failNext("remove", new RoomError("forbidden"));
    await user.click(within(message).getByRole("button", { name: COPY.removeAsk }));
    expect(await within(message).findByText(COPY.failed.forbidden)).toBeInTheDocument();
    expect(within(message).queryByText(COPY.removeQuestion)).not.toBeInTheDocument();
  });

  it("says that a reaction can't always be taken back before the reader reacts", async () => {
    const { user } = open();
    const message = await messageOf("The build is up.");
    expect(within(message).queryByRole("button", { name: /Like/ })).not.toBeInTheDocument();
    await user.click(within(message).getByRole("button", { name: COPY.react }));
    const like = within(message).getByRole("button", { name: /Like/ });
    expect(like).toHaveAccessibleDescription(COPY.reactionLimits);
    await user.click(like);
    const mine = await within(message).findByRole("button", { name: /Like 1/, pressed: true });
    await user.click(mine);
    expect(await within(message).findByRole("button", { name: /Like$/, pressed: false })).toBeInTheDocument();
  });
});

describe("a thread", () => {
  it.each([["wide", 1200], ["narrow", 400]])("opens beside or in place of the channel, and Back and Escape return to its control (%s)", async (kind, px) => {
    demo.control.post("r1", "Ada", "A reply.", root);
    const { user } = open();
    await channelBox();
    setWidth(px);
    const opener = () => within(timeline()).getByRole("button", { name: /1 reply/ });
    for (const leave of [
      () => user.click(screen.getByRole("button", { name: kind === "wide" ? COPY.close : COPY.back })),
      () => user.keyboard("{Escape}"),
    ]) {
      await user.click(opener());
      expect(await screen.findByText("A reply.")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: COPY.thread })).toHaveFocus();
      expect(demo.rooms.state().thread).toEqual(root);
      expect(screen.queryAllByRole("textbox", { name: COPY.newMessage })).toHaveLength(kind === "wide" ? 1 : 0);
      await leave();
      await waitFor(() => expect(threadPane()).toBeNull());
      expect(demo.rooms.state().thread).toBeUndefined();
      expect(opener()).toHaveFocus();
    }
  });

  it("keeps a text for each thread and one for the channel, across threads, channels and widths", async () => {
    const other = demo.control.post("r1", "Cleo", "Another subject.");
    demo.control.addRoom({ id: "r2", name: "design" });
    const { user } = open();
    await user.type(await channelBox(), "to all");
    act(() => demo.control.setState({ thread: root }));
    await user.type(await replyBox(), "to Ben");
    act(() => demo.control.setState({ thread: other }));
    expect(await replyBox()).toHaveValue("");
    await user.type(await replyBox(), "to Cleo");
    setWidth(400);
    act(() => demo.control.setState({ roomId: "r2", thread: undefined }));
    expect(await channelBox()).toHaveValue("");
    act(() => demo.control.setState({ roomId: "r1", thread: root }));
    expect(await replyBox()).toHaveValue("to Ben");
    act(() => demo.control.setState({ thread: undefined }));
    expect(await channelBox()).toHaveValue("to all");
    // Another account sees none of it, and neither does the first one afterwards.
    act(() => demo.control.setState({ account: "ben" }));
    expect(await channelBox()).toHaveValue("");
    act(() => demo.control.setState({ account: "rae" }));
    expect(await channelBox()).toHaveValue("");
  });

  it("puts a reply in the thread and not among the roots", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    expect(await screen.findByText(COPY.noReplies)).toBeInTheDocument();
    await user.type(await replyBox(), "On it{Enter}");
    const reply = await messageOf("On it");
    expect(threadPane()).toContainElement(reply);
    expect([...document.querySelectorAll(".timeline .body")].map((b) => b.textContent)).toEqual(["The build is up."]);
    expect(await within(timeline()).findByRole("button", { name: /1 reply · Rae/ })).toBeInTheDocument();
  });

  it("takes no more replies when its first message is removed or the right to write ends", async () => {
    demo.control.post("r1", "Ada", "A reply.", root);
    demo.control.setState({ thread: root });
    open();
    await replyBox();
    act(() => demo.control.setRight("r1", "r"));
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    act(() => demo.control.setRight("r1", "rw"));
    await replyBox();
    act(() => demo.control.remove("r1", root));
    expect(await screen.findByText(COPY.threadClosed)).toBeInTheDocument();
    expect(screen.getByText("A reply.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: COPY.replyInThread })).not.toBeInTheDocument();
  });

  it("highlights the message a link names, only if it is in that thread", async () => {
    const reply = demo.control.post("r1", "Ada", "A reply.", root);
    const elsewhere = demo.control.post("r1", "Cleo", "Another subject.");
    demo.control.setState({ thread: root, message: reply });
    open();
    expect(await messageOf("A reply.")).toHaveAttribute("aria-current", "true");
    act(() => demo.control.setState({ message: elsewhere }));
    expect(within(threadPane()!).getByText(COPY.unavailable)).toBeInTheDocument();
    expect(screen.queryByText("A reply.")).not.toBeInTheDocument();
  });

  it.each([
    ["a position with another id", (): Partial<{ thread: Mark; message: Mark }> => ({ thread: { ...root, id: "other" } })],
    ["a message that is no root", () => ({ message: { position: 99, id: "x" } })],
  ])("shows nothing for a link with %s", async (_, link) => {
    demo.control.setState(link());
    open();
    expect(await screen.findByText(COPY.unavailable)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: COPY.replyInThread })).not.toBeInTheDocument();
  });

  it("is followed and unfollowed by its own control", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: COPY.follow }));
    await user.click(await screen.findByRole("button", { name: COPY.following, pressed: true }));
    expect(await screen.findByRole("button", { name: COPY.follow, pressed: false })).toBeInTheDocument();
  });
});
