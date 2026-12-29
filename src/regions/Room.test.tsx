import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COPY } from "../data/copy";
import { REPORT_MAX_MS, REPORT_MS } from "../components/Scroller";
import { CHECK_MS } from "../hooks/useRevision";
import { REGION } from "../lib/regions";
import { ME } from "../rooms/demoRooms";
import { RoomError, type Mark } from "../rooms/port";
import { setHidden } from "../test/sdkDouble";
import { demoWith, gate, messageOf, renderAt, type Demo } from "../test/app";
import { MESSAGE_PX, setRoomFor, setWidth } from "../test/setup";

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
    demo.control.failNext("send", new RoomError("quotaExceeded", { retryAfter: 12 }));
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

  it("says so when it is quiet or read-only, and offers no composer where nobody can write", async () => {
    demo.control.addRoom({ id: "r2", name: "empty" });
    demo.control.setState({ roomId: "r2" });
    open();
    expect(await screen.findByText(COPY.quiet)).toBeInTheDocument();
    act(() => demo.control.setState({ roomId: "r1" }));
    await channelBox();
    act(() => demo.control.setRight("r1", "r"));
    expect(await screen.findByText(COPY.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("The build is up.")).toBeInTheDocument();
    // A thread that nobody began can't be begun by this reader.
    expect(screen.queryByRole("button", { name: COPY.replyInThread })).not.toBeInTheDocument();
  });

  it("keeps the text but does not send while the channel can't be reached", async () => {
    const { user } = open();
    await user.type(await channelBox(), "Later");
    demo.control.failNext("readRoots", new RoomError("unavailable"));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText(COPY.stale)).toBeInTheDocument();
    expect(screen.getByText(COPY.cannotReach)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: COPY.send }));
    expect(demo.control.bodies("r1")).toHaveLength(1);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.getByRole("button", { name: COPY.send })).not.toHaveAttribute("aria-disabled"));
    expect(await channelBox()).toHaveValue("Later");
  });

  it("clears everything when access ends, says so, and shows no answer that was on its way", async () => {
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
    expect(screen.getByRole("heading", { name: COPY.unavailable })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(COPY.unavailable);
    await act(async () => wait.open());
    expect(screen.queryByText("The build is up.")).not.toBeInTheDocument();
    act(() => demo.control.setRight("r1", "rw"));
    expect(await channelBox()).toHaveValue("");
    await messageOf("The build is up.");
  });

  it.each([
    ["the host first stops naming the channel", [() => demo.control.setState({ roomId: undefined }), () => demo.control.setRight("r1", null)]],
    ["the host stops naming it right after", [() => demo.control.setRight("r1", null), () => demo.control.setState({ roomId: undefined })]],
    ["another channel is open", [() => demo.control.setState({ roomId: "r2" }), () => demo.control.setRight("r1", null)]],
  ])("keeps no text of a channel whose access ends while %s", async (_, steps) => {
    demo.control.addRoom({ id: "r2", name: "design" });
    const { user } = open();
    await user.type(await channelBox(), "My draft");
    for (const step of steps) await act(async () => step());
    await act(async () => demo.control.setRight("r1", "rw"));
    act(() => demo.control.setState({ roomId: "r1" }));
    expect(await channelBox()).toHaveValue("");
  });

  it.each([
    ["from another channel", "r2"],
    ["from none", undefined],
  ])("opens a channel that the host names before the list has it (%s)", async (_, from) => {
    demo.control.addRoom({ id: "r2", name: "design" });
    demo.control.addRoom({ id: "r3", name: "new", right: null });
    demo.control.setState({ roomId: from });
    open();
    await screen.findByText(from ? COPY.quiet : COPY.pickAChannel);
    // The reader says yes: the list changes and the state names it, in one turn.
    act(() => {
      demo.control.setRight("r3", "rw");
      demo.control.setState({ roomId: "r3" });
    });
    expect(screen.queryByText(COPY.unavailable)).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /new/ })).toBeInTheDocument();
    expect(await channelBox()).toBeInTheDocument();
  });

  it("reads and watches a channel anew when access returns, and takes back that it is unavailable", async () => {
    open();
    await channelBox();
    act(() => demo.control.setRight("r1", null));
    expect(screen.getByRole("status")).toHaveTextContent(COPY.unavailable);
    await act(async () => demo.control.setRight("r1", "rw"));
    await channelBox();
    expect(screen.getByRole("status")).not.toHaveTextContent(COPY.unavailable);
    act(() => void demo.control.post("r1", "Ada", "Welcome back"));
    await messageOf("Welcome back");
  });

  it("says no only on a list that was read after the host named the channel", async () => {
    demo.control.addRoom({ id: "r3", name: "new", right: null });
    open();
    await channelBox();
    // Reading the first message changes the list, which would take the failure that is meant for the next channel.
    await waitFor(async () => expect((await demo.rooms.list())[0].unread).toBe(false));
    await act(async () => {});
    demo.control.failNext("list", new RoomError("unavailable"));
    act(() => demo.control.setState({ roomId: "r3" }));
    expect(await screen.findByText(COPY.loadFailed)).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByText(COPY.unavailable)).toBeInTheDocument();
  });

  it("moves focus to the notice when access ends in a thread", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    await user.type(await replyBox(), "On");
    act(() => demo.control.setRight("r1", null));
    expect(screen.getByRole("heading", { name: COPY.unavailable })).toHaveFocus();
  });

  it("does not take a list that can't be read for a lost channel", async () => {
    demo.control.failNext("list", new RoomError("unavailable"));
    const { user } = open();
    expect(await screen.findByText(COPY.loadFailed)).toBeInTheDocument();
    expect(screen.queryByText(COPY.unavailable)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: COPY.tryAgain }));
    await messageOf("The build is up.");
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

  it("says that the history changed when a restore replaced a message, also within one page", async () => {
    open();
    await messageOf("The build is up.");
    act(() => demo.control.restore("r1"));
    expect(await screen.findByText(COPY.historyChanged)).toBeInTheDocument();
  });

  it("does not read the open channel again for news in another one", async () => {
    demo.control.addRoom({ id: "r2", name: "design" });
    open();
    await channelBox();
    await act(async () => {});
    const read = vi.spyOn(demo.rooms, "readRoots");
    await act(async () => void demo.control.post("r2", "Ada", "Elsewhere"));
    expect(read).not.toHaveBeenCalled();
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

  it("rests while the host has its region hidden, marks nothing read there, and checks when it is back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      open();
      await channelBox();
      await waitFor(async () => expect((await demo.rooms.list())[0].unread).toBe(false));
      setHidden(true);
      act(() => void demo.control.post("r1", "Ada", "While you were away"));
      await messageOf("While you were away");
      const read = vi.spyOn(demo.rooms, "readRoots");
      await act(() => vi.advanceTimersByTimeAsync(2 * CHECK_MS));
      expect(read).not.toHaveBeenCalled();
      expect((await demo.rooms.list())[0].unread).toBe(true);
      setHidden(false);
      expect(read).toHaveBeenCalled();
      await waitFor(async () => expect((await demo.rooms.list())[0].unread).toBe(false));
    } finally {
      setHidden(false);
      vi.useRealTimers();
    }
  });

  it.each([
    ["an error that is no refusal", new Error("lost")],
    ["no receipt, and a host that did not keep it", new RoomError("unknownOutcome")],
  ])("never posts a second message after %s", async (_, error) => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "Hello");
    // It arrives, and the answer is lost.
    demo.control.next("send", (run) => (run(), Promise.reject(error)));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    const again = await screen.findByRole("button", { name: COPY.sendAgain });
    expect(screen.getByText(`${COPY.outcomeUnknown}.`)).toBeInTheDocument();
    await user.type(box, "x{Backspace}!");
    expect(box).toHaveValue("Hello");
    // A refusal now does not prove that the first try failed, so the text stays locked.
    demo.control.failNext("send", new RoomError("quotaExceeded", { limit: "sender" }));
    await user.click(again);
    expect(await screen.findByText(COPY.failed.full.sender)).toBeInTheDocument();
    await user.type(box, "!");
    expect(box).toHaveValue("Hello");
    await user.click(screen.getByRole("button", { name: COPY.sendAgain }));
    await waitFor(() => expect(box).toHaveValue(""));
    expect(demo.control.bodies("r1")).toEqual(["The build is up.", "Hello"]);
  });

  it("takes a conflict after a lost answer for what it is: the first try arrived", async () => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "Hello");
    demo.control.next("send", (run) => (run(), Promise.reject(new Error("lost"))));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    demo.control.failNext("send", new RoomError("conflict"));
    await user.click(await screen.findByRole("button", { name: COPY.sendAgain }));
    await waitFor(() => expect(box).toHaveValue(""));
    expect(screen.getByRole("status")).toHaveTextContent(COPY.sentBefore);
    expect(demo.control.bodies("r1")).toEqual(["The build is up.", "Hello"]);
  });

  it("still shows an unanswered reply after its thread was closed", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    await user.type(await replyBox(), "On it");
    demo.control.failNext("send", new Error("lost"));
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: COPY.sendAgain });
    act(() => demo.control.remove("r1", root));
    await screen.findByText(COPY.threadClosed);
    expect(await replyBox()).toHaveValue("On it");
    await user.click(screen.getByRole("button", { name: COPY.discard }));
    expect(screen.queryByRole("textbox", { name: COPY.replyInThread })).not.toBeInTheDocument();
  });

  it("follows the thread of a send that the host kept, once it is sent", async () => {
    const { user } = open();
    await user.type(await channelBox(), "Maybe");
    await user.click(screen.getByRole("checkbox", { name: COPY.followOnSend }));
    demo.control.loseReceipt("r1", false);
    await user.click(screen.getByRole("button", { name: COPY.send }));
    const pending = await screen.findByRole("list", { name: COPY.outcomeUnknown });
    await user.click(within(pending).getByRole("button", { name: COPY.sendAgain }));
    await waitFor(async () => {
      const page = await demo.rooms.readRoots("r1");
      expect("items" in page && page.items.map((m) => m.following)).toEqual([false, true]);
    });
  });

  it("stays unanswered, and not refused, when the pending sends can't be read either", async () => {
    const { user } = open();
    const box = await channelBox();
    await user.type(box, "Hello");
    await act(async () => {});
    demo.control.loseReceipt("r1", true);
    demo.control.failNext("pending", new RoomError("unavailable"));
    await user.click(screen.getByRole("button", { name: COPY.send }));
    expect(await screen.findByText(`${COPY.outcomeUnknown}.`)).toBeInTheDocument();
    expect(box).toHaveAttribute("readonly");
    expect(screen.queryByText(COPY.failed.unavailable)).not.toBeInTheDocument();
    // Once they can, the host's list has it, and the field is free.
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await screen.findByRole("list", { name: COPY.outcomeUnknown })).toHaveTextContent("Hello");
    expect(box).toHaveValue("");
  });

  it("keeps a text locked while its send is on the way, also when the reader leaves and returns", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    await user.type(await replyBox(), "On it");
    const wait = gate();
    demo.control.next("send", async (run) => (await wait.opened, run()));
    await user.keyboard("{Enter}");
    act(() => demo.control.setState({ thread: undefined }));
    act(() => demo.control.setState({ thread: root }));
    const box = await replyBox();
    await user.type(box, "!{Enter}");
    expect(box).toHaveValue("On it");
    await act(async () => wait.open());
    await waitFor(() => expect(box).toHaveValue(""));
    expect(demo.control.bodies("r1")).toEqual(["The build is up.", "On it"]);
  });

  it("offers to edit a pending send as a new one only if it is refused for good, and never over another text", async () => {
    const { user } = open();
    const box = await channelBox();
    demo.control.loseReceipt("r1", true);
    await user.type(box, "First{Enter}");
    demo.control.failNext("retry", new RoomError("unknownOutcome"));
    await user.click(await screen.findByRole("button", { name: COPY.sendAgain }));
    await screen.findByText(COPY.failed.unknownOutcome);
    expect(screen.queryByRole("button", { name: COPY.move })).not.toBeInTheDocument();
    demo.control.failNext("retry", new RoomError("gone"));
    await user.click(screen.getByRole("button", { name: COPY.sendAgain }));
    await screen.findByRole("button", { name: COPY.move });
    await user.type(box, "Something else");
    expect(screen.queryByRole("button", { name: COPY.move })).not.toBeInTheDocument();
    expect(box).toHaveValue("Something else");
  });

  it("follows nothing for the account that signed in while a message was on its way", async () => {
    const { user } = open();
    await user.type(await channelBox(), "Hello");
    await user.click(screen.getByRole("checkbox", { name: COPY.followOnSend }));
    const wait = gate();
    demo.control.next("send", async (run) => (await wait.opened, run()));
    const follow = vi.spyOn(demo.rooms, "follow");
    await user.click(screen.getByRole("button", { name: COPY.send }));
    act(() => demo.control.setState({ account: "ben" }));
    await act(async () => wait.open());
    await waitFor(() => expect(demo.control.bodies("r1")).toContain("Hello"));
    expect(follow).not.toHaveBeenCalled();
  });

  it("shows an unanswered reply in the channel too, and settles a stored one without the right to write", async () => {
    demo.control.setState({ thread: root });
    const { user } = open();
    await user.type(await replyBox(), "Maybe");
    demo.control.loseReceipt("r1", true);
    await user.keyboard("{Enter}");
    await screen.findByRole("list", { name: COPY.outcomeUnknown });
    act(() => demo.control.setState({ thread: undefined }));
    const pending = screen.getByRole("list", { name: COPY.outcomeUnknown });
    await user.click(within(pending).getByRole("button", { name: COPY.goToThread }));
    expect(demo.rooms.state().thread).toEqual(root);
    act(() => demo.control.setRight("r1", "r"));
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: COPY.sendAgain }));
    await waitFor(() => expect(screen.queryByRole("list", { name: COPY.outcomeUnknown })).not.toBeInTheDocument());
    expect(demo.control.bodies("r1").filter((b) => b === "Maybe")).toHaveLength(1);
  });

  it("gives the text back when a pending send is refused for good", async () => {
    const { user } = open();
    const box = await channelBox();
    demo.control.loseReceipt("r1", false);
    await user.type(box, "Between us{Enter}");
    expect(screen.queryByRole("button", { name: COPY.move })).not.toBeInTheDocument();
    demo.control.failNext("retry", new RoomError("audienceChanged"));
    await user.click(await screen.findByRole("button", { name: COPY.sendAgain }));
    const move = await screen.findByRole("button", { name: COPY.move });
    expect(screen.getByText(COPY.moveHint)).toBeInTheDocument();
    await user.click(move);
    await waitFor(() => expect(screen.queryByRole("list", { name: COPY.outcomeUnknown })).not.toBeInTheDocument());
    expect(box).toHaveValue("Between us");
    expect(box).toHaveFocus();
  });

  it("marks the roots read, but no reply until its thread was shown", async () => {
    demo.control.post("r1", "Ada", "A reply.", root);
    await demo.rooms.follow("r1", root, true);
    open();
    const button = await screen.findByRole("button", { name: new RegExp(COPY.newReplies) });
    const rootsUnread = async () => {
      const page = await demo.rooms.readRoots("r1");
      return "items" in page && page.items.some((m) => m.unread);
    };
    await waitFor(async () => expect(await rootsUnread()).toBe(false));
    expect((await demo.rooms.list())[0].unread).toBe(true);
    fireEvent.click(button);
    await thread();
    await waitFor(async () => expect((await demo.rooms.list())[0].unread).toBe(false));
    await waitFor(() => expect(screen.queryByText(COPY.newReplies)).not.toBeInTheDocument());
  });
});

describe("the scroll position", () => {
  const list = () => timeline();
  const unread = async () => {
    const page = await demo.rooms.readRoots("r1");
    return "items" in page ? page.items.filter((m) => m.unread).length : -1;
  };
  const fill = (n: number, from: string) => {
    for (let i = 1; i <= n; i++) demo.control.post("r1", from, `Message ${i}`);
  };

  it("opens at the first unread message, and marks read only what was on the screen", async () => {
    setRoomFor(3);
    fill(9, "Ben");
    open();
    await messageOf("Message 9");
    expect(list().scrollTop).toBe(0);
    await waitFor(async () => expect(await unread()).toBe(7));
    // A jump to the end leaves a gap, and nothing past it counts.
    await act(async () => { list().scrollTop = 100_000; });
    await act(() => new Promise((done) => setTimeout(done, REPORT_MS + 50)));
    expect(await unread()).toBe(7);
    const report = vi.spyOn(demo.rooms, "markRootsRead");
    for (let top = 0; top <= 700; top += 200) await act(async () => { list().scrollTop = top; });
    await waitFor(async () => expect(await unread()).toBe(0));
    // Once the reader rests, not once for each message.
    expect(report).toHaveBeenCalledOnce();
  });

  it("opens at the end when all is read, stays there for news, and does not move a reader who is elsewhere", async () => {
    setRoomFor(3);
    demo = demoWith();
    fill(9, ME);
    open();
    await messageOf("Message 9");
    expect(list().scrollTop).toBe(6 * MESSAGE_PX);
    act(() => void demo.control.post("r1", "Ada", "News"));
    await messageOf("News");
    expect(list().scrollTop).toBe(7 * MESSAGE_PX);
    await act(async () => { list().scrollTop = 150; });
    act(() => void demo.control.post("r1", "Ada", "More"));
    await messageOf("More");
    expect(list().scrollTop).toBe(150);
  });

  it("stays at the end when the list gets shorter", async () => {
    setRoomFor(4);
    demo = demoWith();
    fill(9, ME);
    open();
    await messageOf("Message 9");
    setRoomFor(2);
    expect(list().scrollTop).toBe(7 * MESSAGE_PX);
  });

  it.each([
    ["a frame without a size", () => setRoomFor(0), () => setRoomFor(3)],
    ["a region that the host hides", () => setHidden(true), () => setHidden(false)],
  ])("leaves what came during %s below, also when more comes afterwards", async (_, hide, show) => {
    setRoomFor(3);
    demo = demoWith();
    fill(9, ME);
    open();
    await messageOf("Message 9");
    hide();
    act(() => fill(4, "Ada"));
    await waitFor(() => expect(document.querySelectorAll(".timeline article")).toHaveLength(13));
    show();
    expect(list().scrollTop).toBe(6 * MESSAGE_PX);
    act(() => void demo.control.post("r1", "Ada", "One more"));
    await messageOf("One more");
    expect(list().scrollTop).toBe(6 * MESSAGE_PX);
  });

  it("opens at the end once a frame that was drawn without a size has one", async () => {
    setRoomFor(0);
    demo = demoWith();
    fill(9, ME);
    open();
    await messageOf("Message 9");
    setRoomFor(3);
    expect(list().scrollTop).toBe(6 * MESSAGE_PX);
  });

  it("is where the reader left it, after a thread in its place and after another channel", async () => {
    setRoomFor(3);
    setWidth(400);
    demo.control.addRoom({ id: "r2", name: "design" });
    fill(9, ME);
    open();
    await messageOf("Message 9");
    await act(async () => { list().scrollTop = 250; });
    act(() => demo.control.setState({ thread: root }));
    await waitFor(() => expect(document.querySelector(".timeline")).toBeNull());
    act(() => demo.control.setState({ thread: undefined }));
    expect(list().scrollTop).toBe(250);
    act(() => demo.control.setState({ roomId: "r2" }));
    await screen.findByText(COPY.quiet);
    act(() => demo.control.setState({ roomId: "r1" }));
    await messageOf("Message 9");
    expect(list().scrollTop).toBe(250);
  });

  it("shows the message that a link names", async () => {
    setRoomFor(3);
    fill(9, ME);
    demo.control.setState({ message: { position: 6, id: "m6" } });
    open();
    expect(await messageOf("Message 5")).toHaveAttribute("aria-current", "true");
    expect(list().scrollTop).toBe(4 * MESSAGE_PX);
  });

  it("reports what was shown when the reader leaves at once, but not to another account", async () => {
    setRoomFor(3);
    fill(9, "Ben");
    demo.control.addRoom({ id: "r2", name: "design" });
    open();
    await messageOf("Message 9");
    const report = vi.spyOn(demo.rooms, "markRootsRead");
    for (let top = 0; top <= 800; top += 200) await act(async () => { list().scrollTop = top; });
    expect(report).not.toHaveBeenCalled();
    act(() => demo.control.setState({ roomId: "r2" }));
    expect(report).toHaveBeenCalledOnce();
    await waitFor(async () => expect(await unread()).toBe(0));

    act(() => void demo.control.post("r2", "Ada", "For Rae"));
    await messageOf("For Rae");
    report.mockClear();
    act(() => demo.control.setState({ account: "ben", roomId: undefined }));
    await act(() => new Promise((done) => setTimeout(done, REPORT_MS + 50)));
    expect(report).not.toHaveBeenCalled();
  });

  it("does not wait for a reader who never rests", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setRoomFor(3);
      fill(29, "Ben");
      open();
      await messageOf("Message 29");
      const report = vi.spyOn(demo.rooms, "markRootsRead");
      const step = REPORT_MS / 2;
      for (let i = 1; i * step <= REPORT_MAX_MS; i++) {
        await act(async () => { list().scrollTop = i * MESSAGE_PX; });
        await act(() => vi.advanceTimersByTimeAsync(step));
      }
      expect(report).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells the host again what it did not hear", async () => {
    demo.control.failNext("markRootsRead", new RoomError("unavailable"));
    open();
    await messageOf("The build is up.");
    await act(() => new Promise((done) => setTimeout(done, REPORT_MS + 50)));
    expect(await unread()).toBe(1);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(async () => expect(await unread()).toBe(0));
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
    expect(await screen.findByText(COPY.editedMeanwhile)).toBeInTheDocument();
    const now = await messageOf("From my phone");
    expect(box).toHaveValue("First");
    await user.click(within(now).getByRole("button", { name: COPY.saveOver }));
    const saved = await messageOf("First");
    expect(within(saved).getByText(COPY.edited)).toBeInTheDocument();
    await waitFor(() => expect(within(saved).queryByRole("textbox")).not.toBeInTheDocument());
  });

  it("asks before an edit replaces a version that came while the reader wrote", async () => {
    const mine = demo.control.post("r1", ME, "v1");
    const { user } = open();
    await user.click(within(await messageOf("v1")).getByRole("button", { name: COPY.edit }));
    await user.type(screen.getByRole("textbox", { name: COPY.editLabel }), " and more");
    const edit = vi.spyOn(demo.rooms, "edit");
    act(() => demo.control.rewrite("r1", mine, "v2 from my phone"));
    const message = await messageOf("v2 from my phone");
    expect(within(message).getByText(COPY.editedMeanwhile)).toBeInTheDocument();
    expect(within(message).queryByRole("button", { name: COPY.save })).not.toBeInTheDocument();
    expect(edit).not.toHaveBeenCalled();
    await user.click(within(message).getByRole("button", { name: COPY.saveOver }));
    await messageOf("v1 and more");
  });

  it("keeps focus on a control while it works, and on the message once it is removed", async () => {
    demo.control.post("r1", "Ada", "A reply.", root);
    demo.control.post("r1", ME, "Oops");
    const { user } = open();
    const message = await messageOf("Oops");
    act(() => demo.control.setState({ thread: root }));
    const follow = await screen.findByRole("button", { name: COPY.follow });
    const wait = gate();
    demo.control.next("follow", async (run) => (await wait.opened, run()));
    follow.focus();
    await user.keyboard("{Enter}");
    // A browser takes the focus from a disabled button; jsdom does not.
    expect(follow).toHaveAttribute("aria-disabled", "true");
    expect(follow).toBeEnabled();
    expect(follow).toHaveFocus();
    await act(async () => wait.open());
    act(() => demo.control.setState({ thread: undefined }));
    await user.click(within(message).getByRole("button", { name: COPY.remove }));
    await user.click(within(message).getByRole("button", { name: COPY.remove }));
    const gone = (await screen.findByText(COPY.removed)).closest("article");
    await waitFor(() => expect(gone).toHaveFocus());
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

  it("says it too before the reader joins somebody else's reaction", async () => {
    await demo.rooms.react("r1", root, "like", true, "k1");
    const read = demo.rooms.readRoots;
    demo.rooms.readRoots = async (...args) => {
      const page = await read(...args);
      if ("items" in page) page.items.forEach((m) => m.reactions?.forEach((r) => { delete r.mine; }));
      return page;
    };
    const { user } = open();
    const message = await messageOf("The build is up.");
    const react = vi.spyOn(demo.rooms, "react");
    await user.click(within(message).getByRole("button", { name: /Like 1/ }));
    expect(react).not.toHaveBeenCalled();
    expect(within(message).getByText(COPY.reactionLimits)).toBeInTheDocument();
    await user.click(within(message).getByRole("button", { name: /Like 1/ }));
    expect(react).toHaveBeenCalledOnce();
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
    ["a thread that is a reply", () => ({ thread: demo.control.post("r1", "Ada", "A reply.", root) })],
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
