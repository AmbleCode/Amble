// POSIX-only: symlink fixtures
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pino from "pino";
import { describe, expect, test } from "vitest";
import {
  WorkspaceFilesSession,
  type WorkspaceFilesSessionHost,
} from "./workspace-files-session.js";
import { FileObserver } from "../../file-explorer/observer.js";
import { DownloadTokenStore } from "../../file-download/token-store.js";
import type { SessionOutboundMessage } from "../../messages.js";
import { isPlatform } from "../../../test-utils/platform.js";

describe.skipIf(isPlatform("win32"))("WorkspaceFilesSession upload downloads (POSIX)", () => {
  test("refuses a symlink inside the uploads root that resolves outside it", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "paseo-upload-token-"));
    const outside = await mkdtemp(path.join(os.tmpdir(), "paseo-upload-outside-"));
    try {
      const uploadsRoot = path.join(home, "uploads", "upload-a");
      await mkdir(uploadsRoot, { recursive: true });
      const secret = path.join(outside, "secret.txt");
      await writeFile(secret, "top secret\n", "utf-8");
      await symlink(secret, path.join(uploadsRoot, "secret-link.txt"));

      const emitted: SessionOutboundMessage[] = [];
      const host: WorkspaceFilesSessionHost = {
        emit: (message) => emitted.push(message),
        emitBinary: async () => undefined,
        hasBinaryChannel: () => false,
        retainWorkspaceDemand: () => () => {},
      };
      const subsystem = new WorkspaceFilesSession({
        fileObserver: new FileObserver(),
        host,
        downloadTokenStore: new DownloadTokenStore({ ttlMs: 60_000 }),
        paseoHome: home,
        logger: pino({ level: "silent" }),
      });

      await subsystem.handleFileDownloadTokenRequest({
        type: "file_download_token_request",
        cwd: "",
        path: "",
        uploadPath: path.join(uploadsRoot, "secret-link.txt"),
        requestId: "req-upload-link",
      });

      const message = emitted[0];
      if (message?.type !== "file_download_token_response") {
        throw new Error(`expected file_download_token_response, got ${message?.type}`);
      }
      expect(message.payload.token).toBeNull();
      expect(message.payload.error).toContain("Access outside of workspace is not allowed");
    } finally {
      await rm(home, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
