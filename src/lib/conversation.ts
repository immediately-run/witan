import { createContext, useContext } from "react";
import type { Rooms } from "../rooms/port";
import type { Drafts } from "./drafts";

/** What everything inside one open channel shares. */
export interface Conversation {
  rooms: Rooms;
  roomId: string;
  drafts: Drafts;
  /** Where each list was left, by place. A list that was left at its end has no entry. */
  positions: Map<string, number>;
  /** `unsure`: the channel can't be reached, so the right to write may be out of date. */
  write: "yes" | "no" | "unsure";
  /** Goes up when everything has to be read again; `refresh` raises it. */
  revision: number;
  refresh(): void;
  announce(message: string): void;
}

export const ConversationContext = createContext<Conversation | null>(null);

export function useConversation(): Conversation {
  const conversation = useContext(ConversationContext);
  if (!conversation) throw new Error("useConversation outside a channel");
  return conversation;
}
