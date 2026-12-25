import { describe, expect, test } from "vitest";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

describe("amble ai managed provider feature", () => {
  test("keeps the capability optional for older hosts", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "old-host",
        features: {},
      }).features?.ambleAi,
    ).toBeUndefined();
  });

  test("parses the advertised capability from a managed host", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "new-host",
        features: { ambleAi: true },
      }).features?.ambleAi,
    ).toBe(true);
  });
});

describe("verified host tier", () => {
  test("omits the tier for a host that predates the field", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "old-host" }).hostTier,
    ).toBeUndefined();
  });

  test("carries the daemon's verified paid tier", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "new-host",
        hostTier: "ai",
      }).hostTier,
    ).toBe("ai");
  });

  test.each(["pro", "premium", "business", "enterprise"])(
    "accepts additive tier %s",
    (hostTier) => {
      expect(
        ServerInfoStatusPayloadSchema.parse({
          status: "server_info",
          serverId: "new-host",
          hostTier,
        }).hostTier,
      ).toBe(hostTier);
    },
  );

  test("rejects a tier outside the known set", () => {
    expect(
      ServerInfoStatusPayloadSchema.safeParse({
        status: "server_info",
        serverId: "new-host",
        hostTier: "platinum",
      }).success,
    ).toBe(false);
  });
});

describe("COMPAT(ambleAiRemoved) old-shaped host messages", () => {
  test("an old host with managed flags still parses", () => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "old-host",
      hostTier: "ai",
      features: { ambleAi: true, managedAiScreeningConsent: true },
    });
    expect(parsed.features?.ambleAi).toBe(true);
    expect(parsed.features?.managedAiScreeningConsent).toBe(true);
  });

  test("a new host without the removed fields parses", () => {
    const parsed = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new-host",
      hostTier: "pro",
      features: {},
    });
    expect(parsed.features?.ambleAi).toBeUndefined();
    expect(parsed.features?.managedAiScreeningConsent).toBeUndefined();
  });
});
