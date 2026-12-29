import { COPY } from "../data/copy";
import { RoomError, type RoomErrorCode } from "../rooms/port";

export const codeOf = (e: unknown): RoomErrorCode | undefined => (e instanceof RoomError ? e.code : undefined);

/** Why something was not done, as the reader is told it. */
export function explain(e: unknown): string {
  if (!(e instanceof RoomError)) return COPY.failed.noAnswer;
  if (e.code === "quotaExceeded") return e.retryAfter === undefined ? COPY.failed.full : COPY.failed.tooFast(e.retryAfter);
  return COPY.failed[e.code];
}
