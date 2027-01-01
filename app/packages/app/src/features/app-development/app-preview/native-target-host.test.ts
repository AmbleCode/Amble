import { describe, expect, it } from "vitest";
import { nativeTargetOptions, startableNativeEntry } from "./native-target-host";

const runtime = {
  getSnapshot: (serverId: string) => ({
    connectionStatus: serverId === "mac" ? ("online" as const) : ("offline" as const),
  }),
};
const entries = [
  { key: "a", hostServerId: "mac", hostLabel: "Studio Mac", target: { label: "iPhone" } },
  { key: "b", hostServerId: "old", hostLabel: "Old Mac", target: { label: "iPad" } },
];

describe("native preview target computers", () => {
  it("names each computer's status and disables the offline ones", () => {
    const options = nativeTargetOptions(runtime, entries, [{ serverId: "pc", label: "PC" }]);

    expect(options.map((option) => [option.description, option.disabled])).toEqual([
      ["Studio Mac · Online", false],
      ["Old Mac · Offline", true],
      ["PC · Offline", true],
    ]);
  });

  it("lists no computer on its own when there is no device at all", () => {
    expect(nativeTargetOptions(runtime, [], [{ serverId: "pc", label: "PC" }])).toEqual([]);
  });

  it("will not start a device whose computer is offline", () => {
    expect(startableNativeEntry(runtime, entries, "a")?.key).toBe("a");
    expect(startableNativeEntry(runtime, entries, "b")).toBeUndefined();
  });

  it("leaves a computer usable when its status is unknown", () => {
    expect(startableNativeEntry(undefined, entries, "b")?.key).toBe("b");
  });
});
