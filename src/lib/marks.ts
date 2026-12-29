import type { Mark } from "../rooms/port";

export const sameMark = (a: Mark | undefined, b: Mark | undefined): boolean => a?.position === b?.position && a?.id === b?.id;
export const markKey = (m: Mark): string => `${m.position}.${m.id}`;
