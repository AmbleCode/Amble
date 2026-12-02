import { describe, expect, it } from "vitest";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

describe("server_info cloudComputer", () => {
  const base = { status: "server_info" as const, serverId: "srv-1" };

  it("round-trips without cloudComputer", () => {
    const parsed = ServerInfoStatusPayloadSchema.parse(base);
    expect(parsed.cloudComputer).toBeUndefined();
  });

  it("round-trips with cloudComputer", () => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      ...base,
      cloudComputer: { id: "cloud-1", name: "Dev box" },
    });
    expect(parsed.cloudComputer).toEqual({ id: "cloud-1", name: "Dev box" });
  });

  it("rejects malformed or extra cloudComputer fields", () => {
    expect(() =>
      ServerInfoStatusPayloadSchema.parse({ ...base, cloudComputer: { id: "", name: "x" } }),
    ).toThrow();
    expect(() =>
      ServerInfoStatusPayloadSchema.parse({
        ...base,
        cloudComputer: { id: "c1", name: "x", token: "t" },
      }),
    ).toThrow();
  });
});
