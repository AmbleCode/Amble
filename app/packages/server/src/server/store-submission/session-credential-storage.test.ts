import { mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "../../messages.js";
import { StoreSubmissionSession } from "./session.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const temporaryRoot = realpathSync(tmpdir());
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (
      path.dirname(root) !== temporaryRoot ||
      !path.basename(root).startsWith("amble-store-session-")
    )
      throw new Error("Unexpected temporary fixture path");
    removeTempDirSync(root);
  }
});
function harness() {
  const root = realpathSync(createTempDirSync("amble-store-session-", { cleanup: "manual" }));
  roots.push(root);
  const project = path.join(root, "project");
  mkdirSync(project);
  const messages: SessionOutboundMessage[] = [];
  const log = vi.fn();
  const session = new StoreSubmissionSession({
    allowed: () => true,
    host: { emit: (message) => messages.push(message) },
    logger: { error: log } as unknown as pino.Logger,
  });
  return { root, project, messages, log, session };
}
const credential = JSON.stringify({
  client_email: "synthetic@example.test",
  private_key: "synthetic-session-key",
});

test("the real session credential adapter saves at the existing automatic-consumption path", async () => {
  const { project, session, messages } = harness();
  await session.handleCredentialRequest({
    type: "publish.store.credential.request",
    requestId: "normal",
    cwd: project,
    platform: "android",
    credential,
  });
  expect(messages).toContainEqual(
    expect.objectContaining({
      type: "publish.store.credential.response",
      payload: expect.objectContaining({ status: "saved" }),
    }),
  );
  expect(
    JSON.parse(
      readFileSync(path.join(project, ".amble", "store", "play-service-account.json"), "utf8"),
    ),
  ).toEqual(JSON.parse(credential));
}, 15_000);

test("the real session denies a credential-directory junction with a redacted diagnostic", async () => {
  const { root, project, session, messages, log } = harness();
  const outside = path.join(root, "outside");
  mkdirSync(outside);
  symlinkSync(
    outside,
    path.join(project, ".amble"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await session.handleCredentialRequest({
    type: "publish.store.credential.request",
    requestId: "linked",
    cwd: project,
    platform: "android",
    credential,
  });
  expect(messages).toContainEqual(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({
        code: "STORE_CREDENTIAL_STORAGE_UNSAFE",
        requestId: "linked",
      }),
    }),
  );
  expect(readdirSync(outside)).toEqual([]);
  for (const output of [JSON.stringify(messages), JSON.stringify(log.mock.calls)]) {
    expect(output).not.toContain("synthetic-session-key");
    expect(output).not.toContain(root);
  }
});

test("web token storage denial retains its failed response and redacted diagnostic", async () => {
  const { root, project, session, messages } = harness();
  const outside = path.join(root, "outside");
  mkdirSync(outside);
  symlinkSync(
    outside,
    path.join(project, ".amble"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await session.handleWebTokenRequest({
    type: "publish.web.token.request",
    requestId: "linked-token",
    cwd: project,
    provider: "vercel",
    token: "synthetic-session-token",
  });
  expect(messages).toContainEqual(
    expect.objectContaining({
      type: "publish.web.token.response",
      payload: expect.objectContaining({
        status: "failed",
        requestId: "linked-token",
        message: expect.stringContaining("STORE_CREDENTIAL_STORAGE_UNSAFE"),
      }),
    }),
  );
  expect(readdirSync(outside)).toEqual([]);
  expect(JSON.stringify(messages)).not.toContain("synthetic-session-token");
  expect(JSON.stringify(messages)).not.toContain(root);
});
