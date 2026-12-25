import { describe, expect, it } from "vitest";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

const base = { status: "server_info", serverId: "host" } as const;

describe("server_info disabledFeatures", () => {
  it("is absent on an older host", () => {
    expect(ServerInfoStatusPayloadSchema.parse(base).disabledFeatures).toBeUndefined();
  });

  it("carries the controls the operator turned off", () => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      ...base,
      disabledFeatures: ["devices.pair"],
    });
    expect(parsed.disabledFeatures).toEqual(["devices.pair"]);
  });

  it("rejects a value that is not a list of ids", () => {
    expect(
      ServerInfoStatusPayloadSchema.safeParse({ ...base, disabledFeatures: "devices.pair" })
        .success,
    ).toBe(false);
  });
});
