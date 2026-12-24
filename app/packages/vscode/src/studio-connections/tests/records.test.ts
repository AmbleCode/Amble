import { describe, expect, it } from "vitest";
import {
  KNOWN_DAEMON_PERMISSIONS,
  deriveRecordId,
  isDirectOffer,
  parseOwnerOffer,
  parsePasswordUrl,
  parseSavedRoute,
  parseSavedRoutes,
  pinMatches,
  secretKeyFor,
} from "../records";
import { StudioConnectionError } from "../errors";
import { admitFrame, readAdmissionReply, safeCloseReason } from "../route";
import { OWNER_LAN_PATH, studioOwnerRouteUrl } from "../transport";

const PIN = { serverId: "srv_saved_1", daemonPublicKeyB64: `${"A".repeat(43)}=` };
const RELAY = {
  serverId: PIN.serverId,
  daemonPublicKeyB64: PIN.daemonPublicKeyB64,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

/** Alias so the two test files read the same way. */
const parseSavedRecord = parseSavedRoute;
const LAN = {
  kind: "amble-owner-lan-v1" as const,
  serverId: PIN.serverId,
  daemonPublicKeyB64: PIN.daemonPublicKeyB64,
  endpoint: { address: "192.168.1.40", port: 6777 },
};

describe("saved Developer record conversion", () => {
  const base = { version: 1, id: "host-1", label: "Studio", kind: "paired", ...PIN, offer: RELAY };
  it("reads the old Developer preset as a Viewer and never widens", () => {
    const record = parseSavedRoute({
      ...base,
      permissions: ["workspace.read", "workspace.write", "daemon.read"],
    });
    expect(record.permissions).toEqual(["daemon.read"]);
    expect(record.granted).toEqual(["daemon.read"]);
  });
  it("leaves an Owner grant untouched", () => {
    const owner = ["daemon.read", "daemon.manage", "workspace.read", "workspace.write"];
    expect(parseSavedRoute({ ...base, permissions: owner }).permissions).toEqual(owner);
  });
});

describe("saved host metadata", () => {
  it("keeps the host identity pin and the granted scope, and nothing secret", () => {
    const record = parseSavedRoute({
      version: 1,
      id: "host-1",
      label: "Studio",
      kind: "paired",
      ...PIN,
      offer: RELAY,
      permissions: ["daemon.read", "workspace.read", "desktop.use"],
    });
    expect(record.serverId).toBe(PIN.serverId);
    expect(record.daemonPublicKeyB64).toBe(PIN.daemonPublicKeyB64);
    expect(record.granted).toEqual(["daemon.read", "workspace.read", "desktop.use"]);
    expect(Object.keys(record).sort()).toEqual([
      "daemonPublicKeyB64",
      "granted",
      "id",
      "kind",
      "label",
      "offer",
      "permissions",
      "serverId",
      "version",
    ]);
  });

  it("tolerates an unknown permission without treating it as authority", () => {
    const record = parseSavedRoute({
      version: 1,
      id: "host-1",
      label: "Studio",
      kind: "paired",
      ...PIN,
      offer: RELAY,
      permissions: ["daemon.read", "future.manage", "another.newthing"],
    });
    expect(record.permissions).toEqual(["daemon.read", "future.manage", "another.newthing"]);
    expect(record.granted).toEqual(["daemon.read"]);
    for (const permission of KNOWN_DAEMON_PERMISSIONS) {
      if (permission === "daemon.read") continue;
      expect(record.granted).not.toContain(permission);
    }
  });

  it("collapses a repeated permission rather than widening it", () => {
    const record = parseSavedRoute({
      version: 1,
      id: "host-1",
      label: "Studio",
      kind: "paired",
      ...PIN,
      offer: RELAY,
      permissions: ["daemon.read", "daemon.read", "workspace.read"],
    });
    expect(record.permissions).toEqual(["daemon.read", "workspace.read"]);
    expect(record.granted).toEqual(["daemon.read", "workspace.read"]);
  });

  it("refuses an empty or malformed paired permission set", () => {
    for (const permissions of [[], ["Daemon.Read"], [""], [42]]) {
      expect(() =>
        parseSavedRoute({
          version: 1,
          id: "host-1",
          label: "Studio",
          kind: "paired",
          ...PIN,
          offer: RELAY,
          permissions,
        }),
      ).toThrow(StudioConnectionError);
    }
  });

  it("allows a password or local record to carry no permission set at all", () => {
    const password = parseSavedRecord({
      version: 1,
      id: "pw-1",
      label: "Remote",
      kind: "password",
      url: "wss://host.test/ws",
    });
    expect(password.granted).toEqual([]);
    expect(password.offer).toBeUndefined();
    expect(password.serverId).toBeUndefined();
    const local = parseSavedRecord({
      version: 1,
      id: "local-1",
      label: "This computer",
      kind: "local",
      localHome: "/home/person/.amble",
    });
    expect(local.granted).toEqual([]);
    expect(local.offer).toBeUndefined();
  });

  it("refuses a half-present identity pin rather than reading it as absent", () => {
    expect(() =>
      parseSavedRecord({
        version: 1,
        id: "pw-1",
        label: "Remote",
        kind: "password",
        serverId: "pw-1",
        daemonPublicKeyB64: "",
        url: "wss://host.test/ws",
      }),
    ).toThrow(StudioConnectionError);
  });

  it("refuses metadata of an unknown version or a missing pin", () => {
    expect(() => parseSavedRoute({ version: 2 })).toThrow(StudioConnectionError);
    expect(() =>
      parseSavedRoute({
        version: 1,
        id: "h",
        label: "L",
        kind: "paired",
        offer: RELAY,
        permissions: ["daemon.read"],
      }),
    ).toThrow(StudioConnectionError);
  });

  it("refuses an offer the protocol rejects, including a missing key", () => {
    expect(() => parseOwnerOffer({ ...RELAY, daemonPublicKeyB64: "" })).toThrow(
      StudioConnectionError,
    );
    expect(() => parseOwnerOffer({ ...RELAY, relayEndpoint: "" })).toThrow(StudioConnectionError);
    expect(() => parseOwnerOffer({ ...RELAY, relayUseTls: "yes" })).toThrow(StudioConnectionError);
    expect(() => parseOwnerOffer({ ...RELAY, extra: true })).toThrow(StudioConnectionError);
    expect(parseOwnerOffer(RELAY)).toMatchObject({ serverId: PIN.serverId });
  });

  it("drops one corrupt member instead of hiding every saved host", () => {
    const good = {
      version: 1,
      id: "host-1",
      label: "Studio",
      kind: "paired",
      ...PIN,
      offer: RELAY,
      permissions: ["daemon.read"],
    };
    const records = parseSavedRoutes([good, { version: 9 }, good, null, "nonsense"]);
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe("host-1");
    expect(parseSavedRoutes("not an array")).toEqual([]);
  });

  it("normalises a password address and refuses credential-bearing forms", () => {
    expect(parsePasswordUrl("ws://host.test:6777/ws")).toBe("ws://host.test:6777/ws");
    for (const url of [
      "https://host.test/ws",
      "ws://host.test/other",
      "ws://user:pass@host.test/ws",
      "ws://host.test/ws?token=x",
      "ws://host.test/ws#f",
      "not a url",
      "",
    ]) {
      expect(() => parsePasswordUrl(url)).toThrow(StudioConnectionError);
    }
  });

  it("derives one stable id per host so re-import updates rather than duplicates", () => {
    const first = deriveRecordId("paired", PIN, "tls");
    expect(deriveRecordId("paired", PIN, "tls")).toBe(first);
    expect(deriveRecordId("paired", PIN, "plain")).not.toBe(first);
    expect(first).toMatch(/^[a-z0-9._-]+$/);
    expect(first.length).toBeLessThanOrEqual(128);
  });

  it("keys every credential by record, never by host address", () => {
    expect(secretKeyFor("host-1")).toBe("amble.studio.host.credential:host-1");
    expect(secretKeyFor("host-1")).not.toContain(PIN.serverId);
    expect(secretKeyFor("host-1")).not.toContain("relay.example.test");
  });

  it("pins a route only when both identity fields match", () => {
    expect(pinMatches(RELAY, PIN)).toBe(true);
    expect(pinMatches({ ...RELAY, serverId: "srv_other" }, PIN)).toBe(false);
    expect(pinMatches({ ...RELAY, daemonPublicKeyB64: `${"B".repeat(43)}=` }, PIN)).toBe(false);
    expect(pinMatches(LAN, PIN)).toBe(true);
  });
});

describe("owner route addresses", () => {
  it("builds the relay client URL the protocol defines", () => {
    const url = new URL(studioOwnerRouteUrl(RELAY));
    expect(url.protocol).toBe("wss:");
    expect(url.hostname).toBe("relay.example.test");
    // `new URL` drops the default 443 for wss, exactly as the protocol owner does.
    expect(url.port).toBe("");
    expect(url.pathname).toBe("/ws");
    expect(url.searchParams.get("role")).toBe("client");
    expect(url.searchParams.get("serverId")).toBe(PIN.serverId);
    expect(url.searchParams.get("v")).toBe("2");
    // A relay URL must never carry a credential, a code or a token.
    expect(url.searchParams.get("key")).toBeNull();
    expect(url.searchParams.get("password")).toBeNull();
    expect(url.searchParams.get("token")).toBeNull();
    expect(url.username).toBe("");
    expect(url.password).toBe("");
    expect(url.hash).toBe("");
  });

  it("uses plain ws when the host advertises no TLS, and brackets IPv6", () => {
    expect(studioOwnerRouteUrl({ ...RELAY, relayUseTls: false }).startsWith("ws://")).toBe(true);
    // A non-default port is preserved.
    expect(new URL(studioOwnerRouteUrl({ ...RELAY, relayUseTls: false })).port).toBe("443");
    const url = new URL(studioOwnerRouteUrl({ ...RELAY, relayEndpoint: "[2001:db8::1]:8443" }));
    expect(url.hostname).toBe("[2001:db8::1]");
    expect(url.port).toBe("8443");
  });

  it("builds the pinned owner LAN path the protocol defines", () => {
    expect(studioOwnerRouteUrl(LAN)).toBe(`ws://192.168.1.40:6777${OWNER_LAN_PATH}`);
    expect(isDirectOffer(LAN)).toBe(true);
    expect(isDirectOffer(RELAY)).toBe(false);
  });

  it("refuses an unusable relay endpoint rather than dialling it", () => {
    for (const relayEndpoint of ["relay.example.test", "relay.example.test:0", "relay:99999"]) {
      expect(() => studioOwnerRouteUrl({ ...RELAY, relayEndpoint })).toThrow();
    }
  });
});

describe("owner admission frames", () => {
  // The saved offer is what the owner router pins a learned route against.
  const readyReply = (frame: unknown) => readAdmissionReply(frame, RELAY);
  it("sends exactly the admission request the host expects", () => {
    const frame = JSON.parse(admitFrame("credential-value")) as Record<string, unknown>;
    expect(Object.keys(frame)).toEqual(["type", "credential"]);
    expect(frame.type).toBe("amble.owner.admit");
  });

  it("reads the host's ready frame and its learned routes", () => {
    const reply = readyReply(
      JSON.stringify({
        type: "amble.owner.ready",
        relayOffer: RELAY,
        overlayOffer: {
          kind: "amble-owner-overlay-v1",
          serverId: PIN.serverId,
          daemonPublicKeyB64: PIN.daemonPublicKeyB64,
          endpoint: { address: "100.101.102.103", port: 6777 },
        },
      }),
    );
    expect(reply?.kind).toBe("ready");
    if (reply?.kind !== "ready") throw new Error("expected ready");
    expect(reply.relayOffer?.relayEndpoint).toBe(RELAY.relayEndpoint);
    expect(reply.overlayOffer?.endpoint.address).toBe("100.101.102.103");
  });

  it("reads the host's refusal and keeps only its bare diagnostic code", () => {
    const denied = readyReply(
      JSON.stringify({ type: "amble.identity.denied", code: "OWNER_CREDENTIAL_DENIED" }),
    );
    expect(denied).toEqual({ kind: "denied", code: "OWNER_CREDENTIAL_DENIED" });
    const noisy = readyReply(
      JSON.stringify({ type: "amble.identity.denied", code: "failed for /home/person/project" }),
    );
    expect(noisy).toEqual({ kind: "denied", code: "OWNER_ADMISSION_DENIED" });
  });

  it("refuses an overlay offer outside the shared range, and ignores unknown frames", () => {
    const outside = readyReply(
      JSON.stringify({
        type: "amble.owner.ready",
        overlayOffer: {
          kind: "amble-owner-overlay-v1",
          serverId: PIN.serverId,
          daemonPublicKeyB64: PIN.daemonPublicKeyB64,
          endpoint: { address: "192.168.1.9", port: 6777 },
        },
      }),
    );
    // An overlay outside the shared range is a substitution attempt: admission fails closed with
    // the host's bare denial code instead of dropping the frame and waiting out the deadline.
    expect(outside).toEqual({ kind: "denied", code: "OWNER_ADMISSION_DENIED" });
    for (const value of ["", "not json", "{", JSON.stringify({ type: "other" }), 42, null]) {
      expect(readyReply(value as string)).toBeNull();
    }
  });

  it("never lets an arbitrary socket reason become a close reason", () => {
    expect(safeCloseReason("OWNER_ADMISSION_DENIED")).toBe("OWNER_ADMISSION_DENIED");
    for (const value of ["/home/person/secret", "", undefined, 42, "password=hunter2"]) {
      expect(safeCloseReason(value)).toBe("OWNER_CONNECTION_CLOSED");
    }
  });
});
