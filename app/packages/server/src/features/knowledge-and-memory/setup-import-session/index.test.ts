import { expect, test, vi } from "vitest";
import { handleSetupImport, setupImportProjectAuthorizer } from "./index.js";
import type { SetupImportPreview, SetupImportResult } from "@getpaseo/protocol/setup-import";
import { SessionAuthorization } from "../../../server/authorization/index.js";

const request = {
  projectId: "project",
  kind: "skill" as const,
  namespace: "review",
  target: "agents" as const,
  source: "Selected file",
  files: [{ path: "SKILL.md", content: "Review changes" }],
};
const message = {
  type: "agent.skills.import.preview.request" as const,
  requestId: "preview",
  request,
};
const preview: SetupImportPreview = {
  revision: "a".repeat(64),
  destination: ".agents/skills/review",
  source: "Selected file",
  files: [],
};
const result: SetupImportResult = { status: "imported", files: [] };
test("denies before constructing the service or reading untrusted input", async () => {
  const emit = vi.fn();
  const service = vi.fn();
  const denied = {
    ...message,
    get request(): typeof request {
      throw new Error("Must not parse");
    },
  };
  await handleSetupImport(denied, { allowed: () => false, service, emit });
  expect(service).not.toHaveBeenCalled();
  expect(emit.mock.calls[0]![0].payload.code).toBe("SETUP_IMPORT_DENIED");
});
test("both directions require daemon management and deny viewer/developer lanes", () => {
  const operations = [
    { type: "agent.skills.import.preview.request", requestId: "read", request } as const,
    {
      type: "agent.skills.import.apply.request",
      requestId: "write",
      request,
      expectedRevision: preview.revision,
    } as const,
  ];
  const responses = [
    {
      type: "agent.skills.import.preview.response",
      payload: { requestId: "read", preview },
    } as const,
    {
      type: "agent.skills.import.apply.response",
      payload: { requestId: "write", result },
    } as const,
  ];
  for (const access of [
    new SessionAuthorization([]),
    new SessionAuthorization(["workspace.read", "workspace.write"]),
    new SessionAuthorization(["desktop.use"], true),
  ]) {
    for (const operation of operations) expect(access.allowsInbound(operation)).toBe(false);
    for (const response of responses) expect(access.allowsOutbound(response)).toBe(false);
  }
  const owner = new SessionAuthorization(["daemon.manage"]);
  for (const operation of operations) expect(owner.allowsInbound(operation)).toBe(true);
  for (const response of responses) expect(owner.allowsOutbound(response)).toBe(true);
});
test("project authorization is checked again after an asynchronous registry lookup", async () => {
  let allowed = true;
  const authorize = setupImportProjectAuthorizer({
    allowed: () => allowed,
    resolveProject: async () => {
      allowed = false;
      return { projectId: "project" };
    },
  });
  expect(await authorize("project")).toBe(false);
  const resolveProject = vi.fn(async () => ({ projectId: "project" }));
  expect(
    await setupImportProjectAuthorizer({ allowed: () => false, resolveProject })("project"),
  ).toBe(false);
  expect(resolveProject).not.toHaveBeenCalled();
});
test("dispatches the reviewed revision and preserves the correlated result", async () => {
  const emit = vi.fn();
  const apply = vi.fn(async () => result);
  await handleSetupImport(
    {
      type: "agent.skills.import.apply.request",
      requestId: "apply",
      request,
      expectedRevision: preview.revision,
    },
    { allowed: () => true, service: () => ({ preview: async () => preview, apply }), emit },
  );
  expect(apply).toHaveBeenCalledWith(request, preview.revision, false);
  expect(emit).toHaveBeenCalledWith({
    type: "agent.skills.import.apply.response",
    payload: { requestId: "apply", result },
  });
});
test("revocation while reading suppresses the private preview", async () => {
  let allowed = true;
  const emit = vi.fn();
  await handleSetupImport(message, {
    allowed: () => allowed,
    service: () => ({
      preview: async () => {
        allowed = false;
        return preview;
      },
      apply: async () => result,
    }),
    emit,
  });
  expect(emit.mock.calls[0]![0].type).toBe("rpc_error");
  expect(emit.mock.calls[0]![0].payload.code).toBe("SETUP_IMPORT_DENIED");
});
test("filesystem exceptions never expose their contents", async () => {
  const emit = vi.fn();
  await handleSetupImport(message, {
    allowed: () => true,
    service: () => ({
      preview: async () => {
        throw new Error("C:/private/account token=secret");
      },
      apply: async () => result,
    }),
    emit,
  });
  expect(JSON.stringify(emit.mock.calls)).not.toMatch(/private|token|secret/);
  expect(emit.mock.calls[0]![0].payload.code).toBe("SETUP_IMPORT_FAILED");
});
test("preserves actionable known diagnostics and refuses invented diagnostic payloads", async () => {
  for (const code of [
    "SETUP_IMPORT_CREDENTIALS_DENIED",
    "SETUP_IMPORT_EXECUTABLE_UNSUPPORTED",
    "SETUP_IMPORT_PRIVATE_TOKEN_SECRET",
  ]) {
    const emit = vi.fn();
    await handleSetupImport(message, {
      allowed: () => true,
      service: () => ({
        preview: async () => {
          throw new Error(code);
        },
        apply: async () => result,
      }),
      emit,
    });
    const expected = code.endsWith("SECRET") ? "SETUP_IMPORT_FAILED" : code;
    expect(emit.mock.calls[0]![0].payload).toEqual({
      requestId: "preview",
      requestType: "agent.skills.import.preview.request",
      code: expected,
      error: expected,
    });
  }
});
