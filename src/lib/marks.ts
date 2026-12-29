import type { Mark, Message } from "../rooms/port";

export const sameMark = (a: Mark | undefined, b: Mark | undefined): boolean => a?.position === b?.position && a?.id === b?.id;
export const markKey = (m: Mark): string => `${m.position}.${m.id}`;
export const markOf = (key: string): Mark => {
  const dot = key.indexOf(".");
  return { position: Number(key.slice(0, dot)), id: key.slice(dot + 1) };
};

export const firstUnread = (items: Message[]): string | undefined => {
  const first = items.find((m) => m.unread);
  return first && markKey(first.mark);
};
