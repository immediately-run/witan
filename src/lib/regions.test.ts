import { expect, it } from "vitest";
import { REGION, viewForRegion } from "./regions";

it("names a view for each region, and shows both for one it does not know", () => {
  expect(viewForRegion(REGION.channels)).toBe("channels");
  expect(viewForRegion(REGION.room)).toBe("room");
  expect(viewForRegion(null)).toBe("both");
  expect(viewForRegion("stage")).toBe("both");
});
