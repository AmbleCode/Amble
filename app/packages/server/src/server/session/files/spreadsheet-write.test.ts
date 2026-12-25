import { readFile, writeFile, link } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import pino from "pino";
import { WorkspaceFilesSession } from "./workspace-files-session.js";
import { FileObserver } from "../../file-explorer/observer.js";
import { DownloadTokenStore } from "../../file-download/token-store.js";
import { DaemonStateGuard } from "../../daemon-state-guard.js";
import { getExplorerFileVersion, writeExplorerSpreadsheet } from "../../file-explorer/service.js";
import { SessionAuthorization, OWNER_PERMISSIONS } from "../../authorization/index.js";
import type { FileWriteRequest, SessionOutboundMessage } from "../../messages.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("owners save exact XLSX bytes; stale, revoked, missing, outside-root and linked writes are refused", async () => {
  const root = await createTempDir("amble-xlsx-write-", { cleanup: "manual" });
  const file = join(root, "budget.xlsx");
  const emitted: SessionOutboundMessage[] = [];
  let allowed = true;
  const fileObserver = new FileObserver();
  const session = new WorkspaceFilesSession({
    fileObserver,
    host: {
      retainWorkspaceDemand: () => () => {},
      emit: (message) => {
        emitted.push(message);
      },
      emitBinary: async () => {},
      hasBinaryChannel: () => false,
      authorizeFileMutation: async () => allowed,
    },
    paseoHome: root,
    daemonState: new DaemonStateGuard({ paseoHome: root, canAccessDaemonState: () => true }),
    logger: pino({ level: "silent" }),
    downloadTokenStore: new DownloadTokenStore({ ttlMs: 60000 }),
  });
  try {
    await writeFile(file, "initial");
    const version = await getExplorerFileVersion({ root, relativePath: "budget.xlsx" });
    if (version.status !== "ready") throw new Error("fixture");
    const bytes = Buffer.from([80, 75, 0, 255]);
    const request: FileWriteRequest = {
      type: "fs.file.write.request",
      cwd: root,
      path: "budget.xlsx",
      contentEncoding: "xlsx-base64",
      content: bytes.toString("base64"),
      expectedRevision: version.revision,
      expectedModifiedAt: version.modifiedAt,
      requestId: "r1",
    };
    expect(new SessionAuthorization(OWNER_PERMISSIONS).allowsInbound(request)).toBe(true);
    expect(new SessionAuthorization(OWNER_PERMISSIONS, true).allowsInbound(request)).toBe(false);
    await session.handleFileWriteRequest(request);
    expect(await readFile(file)).toEqual(bytes);
    expect(emitted.at(-1)).toMatchObject({ payload: { result: { status: "written" } } });
    await session.handleFileWriteRequest(request);
    expect(emitted.at(-1)).toMatchObject({ payload: { result: { status: "conflict" } } });
    allowed = false;
    await session.handleFileWriteRequest(request);
    expect(emitted.at(-1)).toMatchObject({
      payload: { result: { status: "error", error: "SPREADSHEET_WRITE_DENIED" } },
    });
    allowed = true;
    for (const relativePath of ["../outside.xlsx", "missing.xlsx", "budget.txt"]) {
      const result = await writeExplorerSpreadsheet({
        root,
        relativePath,
        content: request.content,
        expectedRevision: version.revision,
        authorizeWrite: async () => true,
      });
      expect(result.status).not.toBe("written");
    }
    await link(file, join(root, "linked.xlsx"));
    expect(
      (
        await writeExplorerSpreadsheet({
          root,
          relativePath: "linked.xlsx",
          content: request.content,
          expectedRevision: version.revision,
          authorizeWrite: async () => true,
        })
      ).status,
    ).toBe("error");
    expect(await readFile(file)).toEqual(bytes);
  } finally {
    fileObserver.dispose();
    session.dispose();
    await removeTempDir(root);
  }
});
