import { describe, expect, test } from "vitest";
import { createMockStreamEngine } from "@getpaseo/protocol/remote-desktop.mock";
import { StreamControlPlane } from "./control-plane.js";
import { StreamGrants, syncAppOnlyStreamGrants, syncPairedDeviceViewGrants } from "./grants.js";

/**
 * Paired-device remote desktop: the owner keeps control, every paired device
 * gets `view` on every configured source, a source removed from config stops
 * being granted, and a revoked device fails closed. The sync is exercised
 * through the same `refreshGrants` seam the main-protocol door uses.
 */

const SOURCE = "unity-my-game";
const SECOND_SOURCE = "file-notes-doc";
const PHONE = "phone-1";
const TABLET = "tablet-1";

/**
 * An app-only share becomes remotely viewable only through the source the owner
 * chose for it. These assert the denial side as firmly as the grant: no scope
 * means no access, a scope cannot reach a sibling source, a removed source stops
 * being granted, and a revoked device loses it.
 */
describe("syncAppOnlyStreamGrants", () => {
  const scoped = (id: string, sourceId: string, grant: "view" | "control" = "control") => ({
    id,
    streamScope: { sourceId, grant },
  });

  test("a share with no scope gets nothing at all", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(
      grants,
      [{ id: PHONE }, { id: TABLET, streamScope: undefined }],
      [SOURCE],
    );
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
    expect(grants.allows(TABLET, SOURCE, "view")).toBe(false);
  });

  test("an owner's chosen source is granted, and no sibling source with it", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE, SECOND_SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(true);
    // The whole point of an explicit choice: one source, not the configured set.
    expect(grants.allows(PHONE, SECOND_SOURCE, "view")).toBe(false);
    expect(grants.allows(PHONE, SECOND_SOURCE, "control")).toBe(false);
  });

  test("a view-scoped share never authorizes control", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE, "view")], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(true);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(false);
  });

  test("a source removed from configuration stops being granted", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(true);
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], []);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
  });

  test("a revoked device is never re-granted and loses what it had", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(true);
    syncAppOnlyStreamGrants(grants, [{ ...scoped(PHONE, SOURCE), revoked: true }], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(false);
  });

  test("a device dropped from the snapshot loses its grant rather than keeping it", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE), scoped(TABLET, SOURCE)], [SOURCE]);
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(true);
    expect(grants.allows(TABLET, SOURCE, "control")).toBe(false);
  });

  test("a device whose scope is cleared stops being granted", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE]);
    syncAppOnlyStreamGrants(grants, [{ id: PHONE }], [SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
  });

  test("changing a share's scope retires its previous source and control grant", () => {
    const grants = new StreamGrants();
    syncAppOnlyStreamGrants(grants, [scoped(PHONE, SOURCE)], [SOURCE, SECOND_SOURCE]);
    syncAppOnlyStreamGrants(
      grants,
      [scoped(PHONE, SECOND_SOURCE, "view")],
      [SOURCE, SECOND_SOURCE],
    );
    expect(grants.list(PHONE)).toEqual([
      { deviceId: PHONE, sourceId: SECOND_SOURCE, grant: "view" },
    ]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
    expect(grants.allows(PHONE, SECOND_SOURCE, "control")).toBe(false);
  });
});

test("combined grant refresh keeps Quick Access visible to owners and developers while isolating shares", () => {
  const grants = new StreamGrants();
  const sources = [SOURCE, SECOND_SOURCE];
  let shares = [{ id: "viewer", streamScope: { sourceId: SOURCE, grant: "view" as const } }];
  const plane = new StreamControlPlane({
    grants,
    engine: createMockStreamEngine().host,
    refreshGrants: () => {
      grants.revokeDevice("owner");
      for (const source of sources) grants.grant("owner", source, "control");
      syncPairedDeviceViewGrants(grants, [PHONE, TABLET], sources, [PHONE]);
      syncAppOnlyStreamGrants(grants, shares, sources);
    },
  });
  for (const owner of ["owner", PHONE]) {
    expect(
      plane
        .list(owner)
        .sources.map((source) => source.sourceId)
        .sort(),
    ).toEqual([...sources].sort());
    expect(grants.allows(owner, SOURCE, "control")).toBe(true);
  }
  expect(plane.list(TABLET).sources).toHaveLength(2);
  expect(plane.open({ deviceId: TABLET, sourceId: SOURCE, grant: "control" })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(plane.list("viewer").sources.map((source) => source.sourceId)).toEqual([SOURCE]);
  expect(plane.open({ deviceId: "viewer", sourceId: SECOND_SOURCE, grant: "view" })).toEqual({
    status: "denied",
    code: "STREAM_SIBLING_DENIED",
  });
  expect(plane.list("unpaired").sources).toEqual([]);
  shares = [];
  expect(plane.list("viewer").sources).toEqual([]);
  expect(plane.list("owner").sources).toHaveLength(2);
  expect(plane.list(PHONE).sources).toHaveLength(2);
});

describe("syncPairedDeviceViewGrants", () => {
  test("grants view on every configured source to every paired device", () => {
    const grants = new StreamGrants();
    syncPairedDeviceViewGrants(grants, [PHONE, TABLET], [SOURCE, SECOND_SOURCE]);
    for (const device of [PHONE, TABLET])
      for (const source of [SOURCE, SECOND_SOURCE]) {
        expect(grants.allows(device, source, "view")).toBe(true);
        // A synced view grant never authorizes control.
        expect(grants.allows(device, source, "control")).toBe(false);
      }
  });

  test("drops a removed source's view grant", () => {
    const grants = new StreamGrants();
    syncPairedDeviceViewGrants(grants, [PHONE], [SOURCE, SECOND_SOURCE]);
    expect(grants.allows(PHONE, SECOND_SOURCE, "view")).toBe(true);

    syncPairedDeviceViewGrants(grants, [PHONE], [SOURCE]);
    expect(grants.allows(PHONE, SECOND_SOURCE, "view")).toBe(false);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(true);
  });

  test("downgrades a former owner's control grant when current admission is view-only", () => {
    const grants = new StreamGrants();
    grants.grant(PHONE, SOURCE, "control");
    syncPairedDeviceViewGrants(grants, [PHONE], [SOURCE, SECOND_SOURCE]);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(false);
    expect(grants.allows(PHONE, SECOND_SOURCE, "view")).toBe(true);
  });

  test("a paired device never implicitly controls even when the owner does", () => {
    const grants = new StreamGrants();
    grants.grant("owner", SOURCE, "control");
    syncPairedDeviceViewGrants(grants, [PHONE], [SOURCE]);
    expect(grants.allows("owner", SOURCE, "control")).toBe(true);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(true);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(false);
  });

  test("only explicitly identified owner principals receive app control", () => {
    const grants = new StreamGrants();
    syncPairedDeviceViewGrants(grants, [PHONE, TABLET], [SOURCE], [PHONE]);
    expect(grants.allows(PHONE, SOURCE, "control")).toBe(true);
    expect(grants.allows(TABLET, SOURCE, "view")).toBe(true);
    expect(grants.allows(TABLET, SOURCE, "control")).toBe(false);
    syncPairedDeviceViewGrants(grants, [PHONE, TABLET], [], [PHONE]);
    expect(grants.allows(PHONE, SOURCE, "view")).toBe(false);
  });
});

function rig() {
  const engine = createMockStreamEngine().host;
  const grants = new StreamGrants();
  let paired: string[] = [PHONE];
  let sources: string[] = [SOURCE];
  const plane = new StreamControlPlane({
    grants,
    engine,
    refreshGrants: () => syncPairedDeviceViewGrants(grants, paired, sources),
  });
  return {
    plane,
    grants,
    engine,
    setPaired: (next: string[]) => {
      paired = next;
    },
    setSources: (next: string[]) => {
      sources = next;
    },
  };
}

describe("paired-device grants at the main-protocol door", () => {
  test("a source added by a config change is granted on the next request", () => {
    const f = rig();
    expect(f.plane.list(PHONE).sources.map((source) => source.sourceId)).toEqual([SOURCE]);

    f.setSources([SOURCE, SECOND_SOURCE]);
    expect(
      f.plane
        .list(PHONE)
        .sources.map((source) => source.sourceId)
        .sort(),
    ).toEqual([SOURCE, SECOND_SOURCE].sort());
    expect(f.plane.open({ deviceId: PHONE, sourceId: SECOND_SOURCE, grant: "view" }).status).toBe(
      "opened",
    );
    expect(f.plane.list(TABLET).sources).toEqual([]);
  });

  test("device revocation removes the grants and fails closed", () => {
    const f = rig();
    expect(f.plane.open({ deviceId: PHONE, sourceId: SOURCE, grant: "view" }).status).toBe(
      "opened",
    );

    // The owner revocation cascade drops the device from the paired set, then
    // calls grants.revokeDevice + engine.revokeDevice through the relay door.
    f.setPaired([]);
    f.grants.revokeDevice(PHONE);
    f.engine.revokeDevice(PHONE);

    expect(f.plane.list(PHONE).sources).toEqual([]);
    expect(f.plane.open({ deviceId: PHONE, sourceId: SOURCE, grant: "view" })).toEqual({
      status: "denied",
      code: "STREAM_SIBLING_DENIED",
    });
  });

  test("a paired device's view session refuses control input", () => {
    const f = rig();
    const opened = f.plane.open({ deviceId: PHONE, sourceId: SOURCE, grant: "view" });
    if (opened.status !== "opened") throw new Error("expected opened");
    expect(f.plane.input(PHONE, opened.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
  });
});
