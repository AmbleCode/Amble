import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createSigningIdentity, performIdentityOperation } from "@getpaseo/relay/e2ee";
import { PreviewAppIconResponseSchema } from "@getpaseo/protocol/preview-app-icon";
import { afterEach, expect, test, vi } from "vitest";
import sharp from "sharp";
import {
  PairingSnapshot,
  closeTestSnapshots,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost, type PreviewHostDependencies } from "./host.js";
import { previewAppIcon } from "./app-icon.js";

const TARGET = { workspaceId: "workspace-a", scriptName: "web" };
const ICON = { mimeType: "image/png" as const, data: "iVBORw0KGgo=" };
const DENIAL = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
const fixtures: Array<{ host: PrivatePreviewHost; home: string }> = [];
afterEach(() => {
  for (const f of fixtures) f.host.close();
  closeTestSnapshots();
  for (const f of fixtures.splice(0)) rmSync(f.home, { recursive: true, force: true });
});

function setup(appIcon: PreviewHostDependencies["appIcon"] = vi.fn(async () => ICON)) {
  const home = mkdtempSync(join(tmpdir(), "amble-app-icon-"));
  const launch = vi.fn(async () => {});
  const host = new PrivatePreviewHost({
    home,
    serverId: "host",
    pairings: new PairingSnapshot(home),
    appIcon,
    resolve: () => null,
    launch,
    isConfiguredService: async () => true,
  });
  fixtures.push({ home, host });
  const key = createSigningIdentity();
  const code = host.access.approve("Viewer", TARGET);
  const enrolled = host.access.enroll(code, verifiedTestIdentity(code, "preview.enroll", key));
  const credential = enrolled.credential;
  return { host, key, credential, appIcon, launch };
}

function peer(host: PrivatePreviewHost) {
  let resolve: ((value: unknown) => void) | undefined;
  const socket = Object.assign(new EventEmitter(), {
    send: (data: string) => {
      resolve?.(JSON.parse(data));
    },
    close: () => {
      socket.emit("close");
    },
  });
  host.attachLocal(socket);
  return (input: unknown) =>
    new Promise<unknown>((done) => {
      resolve = done;
      socket.emit("message", JSON.stringify(input));
    });
}
function request(
  f: ReturnType<typeof setup>,
  extras: Record<string, unknown> = { includeAppIcon: true },
  key = f.key,
) {
  return performIdentityOperation(
    peer(f.host),
    key,
    "host",
    "preview.link",
    f.credential,
    { type: "lyre.preview.link", credential: f.credential, ...extras },
    { expectLinked: false },
  );
}

test("only the authenticated grant selects the icon and lookup never launches the app", async () => {
  const f = setup();
  const response = await request(f);
  expect(PreviewAppIconResponseSchema.parse(response)).toEqual({ linked: true, appIcon: ICON });
  expect(f.appIcon).toHaveBeenCalledWith(TARGET);
  expect(f.launch).not.toHaveBeenCalled();
  expect(JSON.stringify(response)).not.toContain("workspace");
});
test("legacy links retain their exact response and skip icon lookup", async () => {
  const f = setup();
  expect(await request(f, {})).toEqual({ linked: true });
  expect(f.appIcon).not.toHaveBeenCalled();
});
test("missing icons return null, preserving the initials fallback", async () => {
  const f = setup(async () => null);
  expect(await request(f)).toEqual({ linked: true, appIcon: null });
});
test("a caller cannot select another workspace or use another device's identity", async () => {
  const f = setup();
  expect(await request(f, { includeAppIcon: true, workspaceId: "private-project" })).toEqual(
    DENIAL,
  );
  expect(await request(f, { includeAppIcon: true }, createSigningIdentity())).toEqual({
    ...DENIAL,
    code: "PAIRING_REAPPROVAL_REQUIRED",
  });
  expect(f.appIcon).not.toHaveBeenCalled();
});
test("an unproven credential cannot retrieve display metadata", async () => {
  const f = setup();
  expect(
    await peer(f.host)({
      type: "lyre.preview.link",
      credential: f.credential,
      includeAppIcon: true,
    }),
  ).toEqual(DENIAL);
  expect(f.appIcon).not.toHaveBeenCalled();
});
test("revocation while reading prevents the icon reply", async () => {
  let started!: () => void;
  let release!: () => void;
  const reading = new Promise<void>((resolve) => {
    started = resolve;
  });
  const finish = new Promise<void>((resolve) => {
    release = resolve;
  });
  const f = setup(async () => {
    started();
    await finish;
    return ICON;
  });
  const response = request(f);
  await reading;
  f.host.access.revoke(f.host.access.authenticate(f.credential).id);
  release();
  expect(await response).toEqual(DENIAL);
});
test("large host images become bounded raster replies and active formats are excluded", async () => {
  const data = await sharp(randomBytes(256 * 256 * 3), {
    raw: { width: 256, height: 256, channels: 3 },
  })
    .png()
    .toBuffer();
  const result = await previewAppIcon({ mimeType: "image/png", data: data.toString("base64") });
  expect(result).not.toBeNull();
  expect(JSON.stringify({ linked: true, appIcon: result }).length).toBeLessThan(65536);
  expect((await sharp(Buffer.from(result!.data, "base64")).metadata()).width).toBe(96);
  expect(
    await previewAppIcon({
      mimeType: "image/svg+xml",
      data: Buffer.from("<svg/>").toString("base64"),
    }),
  ).toBeNull();
});
