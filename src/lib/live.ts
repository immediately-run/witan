// live.ts — something read from the host that is read again whenever it may have changed.
import { codeOf } from "./errors";
import type { RoomErrorCode } from "../rooms/port";

export type LiveState<T> =
  | { status: "loading" }
  /**
   * `stale`: the last read failed, and this is what the one before it brought. `read` counts the reads
   * as they begin, so that a view can tell whether this one began after something it has to answer.
   */
  | { status: "ready"; value: T; stale: boolean; read: number }
  | { status: "failed"; code: RoomErrorCode | undefined }
  /** The reader may not see it, or no longer. Nothing of it is kept. */
  | { status: "ended" };

export class Live<T> {
  private state: LiveState<T> = { status: "loading" };
  private readonly listeners = new Set<() => void>();
  /** Answers to a read of an older generation are thrown away. */
  private generation = 0;
  /** How many reads have begun. */
  begun = 0;
  private reading = false;
  private again = false;
  private readonly load: () => Promise<T>;

  constructor(load: () => Promise<T>) {
    this.load = load;
  }

  snapshot = (): LiveState<T> => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Read it again. Asked for during a read, it is read once more after that one. */
  refresh = async (): Promise<void> => {
    if (this.reading) {
      this.again = true;
      return;
    }
    const generation = this.generation;
    this.reading = true;
    do {
      this.again = false;
      const read = ++this.begun;
      let next: LiveState<T>;
      try {
        next = { status: "ready", value: await this.load(), stale: false, read };
      } catch (e) {
        next = this.afterFailure(codeOf(e));
      }
      if (generation !== this.generation) return;
      this.set(next);
    } while (this.again);
    this.reading = false;
  };

  /** Access ended: drop what was read, and whatever is still on its way. */
  end(): void {
    this.stop();
    this.set({ status: "ended" });
  }

  /** Nobody looks any more. A later `refresh` starts anew. */
  stop(): void {
    this.generation++;
    this.reading = false;
    this.again = false;
  }

  private afterFailure(code: RoomErrorCode | undefined): LiveState<T> {
    if (code === "forbidden") return { status: "ended" };
    // The history is another one now, so what was read of the old one is no use.
    if (code === "gone") return { status: "failed", code };
    if (this.state.status === "ready") return { ...this.state, stale: true };
    // It stays ended until a read succeeds.
    return this.state.status === "ended" ? this.state : { status: "failed", code };
  }

  private set(next: LiveState<T>): void {
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }
}
