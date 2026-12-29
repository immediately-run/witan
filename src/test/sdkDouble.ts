// A stand-in for the two things this app asks the SDK today:
//   vi.mock("@immediately-run/sdk", async () => (await import("./test/sdkDouble")).sdkModule);
export const host: { region: string | null; hidden: boolean } = { region: null, hidden: false };
export const sdkModule = { useRegion: () => host.region, useRegionHidden: () => host.hidden };
