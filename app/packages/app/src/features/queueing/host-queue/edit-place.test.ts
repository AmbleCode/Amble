import { describe, expect, it } from "vitest";
import { placeOfRow, queuedDetails, rememberEditPlace, takeEditPlace } from "./edit-place";

describe("edit place", () => {
  const items = [{ id: "one", deviceName: "Study Mac" }, { id: "two" }, { id: "three" }];

  it("names the row an edited message goes back in front of, and its first device", () => {
    expect(placeOfRow(items, "one")).toEqual({ insertBeforeId: "two", deviceName: "Study Mac" });
    expect(placeOfRow(items, "three")).toEqual({});
    expect(placeOfRow(items, "gone")).toBeUndefined();
  });

  it("gives the place once, to the conversation it was taken from", () => {
    rememberEditPlace("host", "agent", { insertBeforeId: "three" });
    expect(takeEditPlace("host", "other")).toBeUndefined();
    expect(takeEditPlace("host", "agent")).toEqual({ insertBeforeId: "three" });
    expect(takeEditPlace("host", "agent")).toBeUndefined();
  });

  it("keeps the first device's name and records who edited", () => {
    expect(queuedDetails("Phone", undefined)).toEqual({ deviceName: "Phone" });
    expect(queuedDetails("Phone", { deviceName: "Study Mac", insertBeforeId: "two" })).toEqual({
      deviceName: "Study Mac",
      editedBy: "Phone",
      insertBeforeId: "two",
    });
  });
});
