import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { PreviewReportContextSchema } from "@getpaseo/protocol/preview-report-context";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";

test("actual host status projects exact lease facts and rejects sibling, retired and extra authority", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-report-context-"));
  const target = { workspaceId: "private-workspace-path", scriptName: "web" };
  let runtimeId = "secret-terminal-id";
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => ({ port: 4321, runtimeId }),
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  const request = async (message: object): Promise<Record<string, unknown>[]> => {
    const messages: Record<string, unknown>[] = [];
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        if (typeof raw === "string") messages.push(JSON.parse(raw));
        queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    let timeout: ReturnType<typeof setTimeout>;
    const closed = new Promise<void>((resolve, reject) => {
      peer.once("close", resolve);
      timeout = setTimeout(() => reject(new Error("No host response")), 1500);
    });
    host.attachDirect(peer);
    peer.emit("message", JSON.stringify(message));
    try {
      await closed;
    } finally {
      clearTimeout(timeout!);
    }
    return messages;
  };
  try {
    const grant = enrollTest(host.access, host.access.approve("phone", target, "attach-only"));
    const other = enrollTest(host.access, host.access.approve("other", target, "attach-only"));
    const [lease] = await request({ type: "lyre.preview.open", credential: grant.credential });
    const legacy = {
      type: "lyre.preview.status",
      credential: grant.credential,
      token: lease!.token,
    };
    expect(await request(legacy)).toEqual([{ active: true }]);
    const status = { ...legacy, includeReportContext: true };
    const [reply] = await request(status);
    const parsed = PreviewReportContextSchema.parse(reply!.reportContext);
    expect(reply!.active).toBe(true);
    expect(parsed.build).toEqual({ state: "unknown" });
    expect(parsed.previewSession).not.toBe(lease!.token);
    expect(
      PreviewReportContextSchema.parse((await request(status))[0]!.reportContext).previewSession,
    ).toBe(parsed.previewSession);
    const serialized = JSON.stringify(reply);
    for (const secret of [grant.credential, String(lease!.token), runtimeId, target.workspaceId])
      expect(serialized).not.toContain(secret);
    const denied = [{ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" }];
    expect(await request({ ...status, credential: other.credential })).toEqual(denied);
    expect(await request({ ...status, token: parsed.previewSession })).toEqual(denied);
    expect(await request({ ...status, reportContext: { previewSession: "chosen" } })).toEqual(
      denied,
    );
    expect(await request({ ...status, includeReportContext: false })).toEqual(denied);
    expect(await request({ ...status, type: "lyre.preview.idle-status" })).toEqual(denied);
    runtimeId = "new-process-same-port";
    expect(await request(status)).toEqual(denied);
  } finally {
    await host.close();
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  }
});
