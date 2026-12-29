// Every sentence this app shows, in one place. Components import them and never spell them again.
import type { Reaction } from "../rooms/port";

export const COPY = {
  // Whole views.
  loading: "Loading…",
  unsupported: "Channels are not available in this version of immediately.run yet.",
  signedOut: "Sign in to see your channels.",
  pickAChannel: "Pick a channel.",
  unavailable: "Conversation unavailable",
  unavailableHint: "It does not exist, it is archived, you may not read it, or you have not opened it to this app.",
  goToChannel: "Go to the channel",
  loadFailed: "Couldn’t load this.",
  tryAgain: "Try again",
  stale: "Not up to date. Trying again…",
  historyChanged: "History changed. It was read again from the start.",
  dismiss: "OK",
  historyLost: "History changed while it was read.",

  // The list of channels.
  channels: "Channels",
  show: "Show",
  all: "All",
  unread: "Unread",
  noChannels: "No channels",
  noChannelsHint: "A channel appears here once you open it to this app.",
  nothingUnread: "Nothing unread.",

  // A channel.
  readOnly: "You can read this channel. You can’t write in it.",
  quiet: "Quiet here. Nobody has written yet.",
  messages: "Messages",
  newMessages: "New messages.",

  // A message.
  agent: "Agent",
  edited: "edited",
  removed: "Message removed",
  react: "React",
  // R-TC-5: said before the person reacts.
  reactionLimits: "A reaction is stored like a message. You can’t take it back once the channel is full or archived, or when you can no longer write in it.",
  reaction: { like: "Like", thanks: "Thanks", eyes: "Looking" } satisfies Record<Reaction, string>,
  edit: "Edit",
  editLabel: "Edit message",
  save: "Save",
  saveOver: "Replace the new version",
  editedMeanwhile: "The message changed while you were editing. Compare it with your text.",
  cancel: "Cancel",
  saved: "Edit saved.",
  remove: "Remove",
  // The host asks when it is somebody else's message, in a dialog of its own.
  removeAsk: "Remove…",
  removeQuestion: "Remove this message for everyone? Its text, edits and reactions are erased. Backups keep them for a while, and a reply may still quote it.",
  removeDone: "Message removed.",

  // A thread.
  thread: "Thread",
  threadMessages: "Messages in this thread",
  back: "Back to the channel",
  close: "Close the thread",
  replyInThread: "Reply in thread",
  replies: (n: number) => (n === 1 ? "1 reply" : `${n} replies`),
  lastReply: (when: string) => `last ${when}`,
  newReplies: "New replies",
  noReplies: "No replies",
  threadClosed: "The first message was removed, so this thread takes no new replies.",
  follow: "Follow",
  following: "Following",
  followHint: "A followed thread shows new replies in the list of channels. It sends no notifications.",

  // Writing.
  newMessage: "New channel message",
  followOnSend: "Follow the thread",
  send: "Send",
  sending: "Sending…",
  sent: "Sent.",
  followFailed: "Sent, but the thread is not followed.",
  cannotReach: "Can’t reach the channel. Your text is kept.",
  outcomeUnknown: "Outcome unknown",
  outcomeUnknownHint: "No answer came, so it may or may not have been sent. Sending it again never sends it twice.",
  sendAgain: "Send again",
  discard: "Discard",
  move: "Edit as a new message",
  moveHint: "Gives up on the first try. If that one was sent after all, the channel has both.",
  moved: "The text is back in the field.",
  goToThread: "Go to the thread",
  discarded: "Discarded. If it was sent, it stays in the channel.",

  // A send that is refused, where the words of `failed` would be about an edit.
  sendFailed: { conflict: "Not sent: this did not match the first try. Look whether it is in the channel, then send it again." },

  failed: {
    noAnswer: "No answer came. Trying again never does it twice.",
    forbidden: "Not done: you can no longer do this here.",
    audienceChanged: "Not sent: somebody can read this channel now who could not before. Check who can read it, then send it again.",
    conflict: "Not saved: the message changed meanwhile. Compare it with your text, then save again.",
    tooFast: (seconds: number) => `Not done: too much at once. Try again in ${seconds} s.`,
    full: {
      sender: "Not done: you have reached your limit of messages here.",
      channel: "Not done: this channel is full.",
      space: "Not done: this space is full.",
      pending: "Not sent: too many of your messages have an unknown outcome. Resolve those first.",
    },
    tooLarge: "Not sent: the text is too long.",
    gone: "Not done: the message is no longer there.",
    invalid: "Not done: that is not possible here.",
    unavailable: "Not done: this is switched off or can’t be reached right now.",
    unknownOutcome: "Still no answer. It may or may not have been sent.",
    unsupported: "Not done: this version of immediately.run can’t do it yet.",
  },
} as const;
