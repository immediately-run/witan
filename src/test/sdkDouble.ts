// A stand-in for what this app asks the SDK today:
//   vi.mock("@immediately-run/sdk", async () => (await import("./test/sdkDouble")).sdkModule);
import { useSyncExternalStore } from "react";
import { act } from "@testing-library/react";

export const host: { region: string | null } = { region: null };
let hidden = false;
const listeners = new Set<(hidden: boolean) => void>();
const onRegionVisibilityChange = (listener: (hidden: boolean) => void) => {
  listeners.add(listener);
  listener(hidden);
  return () => void listeners.delete(listener);
};

/** The host shows something else in place of this region, or shows it again. */
export const setHidden = (now: boolean) => act(() => {
  hidden = now;
  listeners.forEach((l) => l(now));
});

export const sdkModule = {
  useRegion: () => host.region,
  useRegionHidden: () => useSyncExternalStore((l) => onRegionVisibilityChange(l), () => hidden),
  onRegionVisibilityChange,
};
