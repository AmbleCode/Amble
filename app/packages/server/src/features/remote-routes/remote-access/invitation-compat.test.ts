import { z } from "zod";
import { expect, test } from "vitest";
import {
  enrollTest,
  PairingSnapshot,
  closeTestSnapshots,
} from "../../pairing/client-identity/testing.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { generateLocalPairingOffer } from "../../../server/pairing-offer.js";
import { RemoteAccess } from "./access.js";

/** The offer and enrollment rules of the v0.2.6 app, frozen: it cannot be updated from here. */
const V026_PERMISSIONS = z
  .array(
    z.enum([
      "daemon.read",
      "daemon.manage",
      "tunnel.manage",
      "access.manage",
      "app.share",
      "workspace.read",
      "workspace.write",
      "workspace.manage",
      "desktop.use",
      "automation.manage",
      "hub.execute",
      "publish.manage",
      "peer.manage",
      "deploy.manage",
      "deploy.admin",
    ]),
  )
  .min(1)
  .max(32);
const V026Offer = z.object({
  v: z.literal(2),
  serverId: z.string().min(1),
  daemonPublicKeyB64: z.string().min(1),
  relay: z.object({ endpoint: z.string().min(1), useTls: z.boolean().optional() }),
  minimumSecurityMode: z.literal("protected").optional(),
  enrollment: z
    .object({
      kind: z.string(),
      code: z.string().min(1).max(128),
      permissions: V026_PERMISSIONS,
    })
    .strict()
    .optional(),
});

function withAccess(run: (access: RemoteAccess, home: string) => Promise<void> | void) {
  return async () => {
    const home = createTempDirSync("amble-invitation-compat-");
    try {
      await run(new RemoteAccess(new PairingSnapshot(home), () => {}), home);
    } finally {
      closeTestSnapshots();
      removeTempDirSync(home);
    }
  };
}

test(
  "a current computer's pairing link is readable by a v0.2.6 app and redeems to what it names",
  withAccess(async (access, home) => {
    const issued = access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const pairing = await generateLocalPairingOffer({
      paseoHome: home,
      relayEnabled: true,
      enrollment: { kind: "amble-owner-v1", ...issued },
      includeQr: false,
    });
    const encoded = pairing.url!.split("#offer=")[1]!;
    const offer = V026Offer.parse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    const enrolled = enrollTest(access, issued.code);
    // Released apps refuse the reply unless it names exactly what the link named.
    expect([...enrolled.permissions].sort()).toEqual([...offer.enrollment!.permissions].sort());
    // The computer still grants everything the owner approved.
    expect(access.authenticate(enrolled.credential).permissions).toEqual([...OWNER_PERMISSIONS]);
  }),
);

test(
  "a limited approval is never widened by the link",
  withAccess((access) => {
    const issued = access.approve({ permissions: ["workspace.read", "access.manage"] });
    expect(issued.permissions).toEqual(["access.manage", "workspace.read"]);
    const enrolled = enrollTest(access, issued.code);
    expect(access.authenticate(enrolled.credential).permissions).toEqual([
      "access.manage",
      "workspace.read",
    ]);
  }),
);
