import { describe, expect, it } from "vitest";
import { centralInput, fromCentralInput } from "./central-time";

describe("central time boxes", () => {
  it("reads winter and summer times, and refuses an hour that does not happen", () => {
    expect(fromCentralInput("2027-01-04T09:00")!.toISOString()).toBe("2027-01-04T15:00:00.000Z");
    expect(fromCentralInput("2027-07-04T09:00")!.toISOString()).toBe("2027-07-04T14:00:00.000Z");
    expect(fromCentralInput("2027-03-14T02:30")).toBeNull();
    expect(fromCentralInput("soon")).toBeNull();
    expect(centralInput(new Date("2027-01-04T06:05:00Z"))).toBe("2027-01-04T00:05");
  });
});
