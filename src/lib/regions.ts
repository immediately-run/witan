// The regions this app is bound at, and which view each one renders. The host names the
// region; this is the one place the app spells those names.

export const REGION = {
  channels: "panel.spaces.inbox",
  room: "mainpane.spaces.room",
} as const;

export type RegionView = keyof typeof REGION | "both";

/** `null` (plain `vite dev`) and any region this app does not know show both views side by side. */
export function viewForRegion(region: string | null): RegionView {
  switch (region) {
    case REGION.channels:
      return "channels";
    case REGION.room:
      return "room";
    default:
      return "both";
  }
}
