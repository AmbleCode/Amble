import { expect, test } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import type { PaseoConfig } from "@getpaseo/protocol/paseo-config-schema";
import { buildWorkspaceScriptPayloads } from "./script-status-projection.js";
import { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";

const build = (scripts: Record<string, unknown>) =>
  buildWorkspaceScriptPayloads({
    workspaceId: "ws",
    paseoConfig: { scripts } as unknown as PaseoConfig,
    runtimeStore: new WorkspaceScriptRuntimeStore(),
  });

test("marks a service that is not an app and leaves apps and plain scripts unmarked", () => {
  const payloads = build({
    backend: { type: "service", command: "node api.js" },
    preview: { type: "service", command: "vite" },
    test: { command: "vitest" },
  });
  const byName = Object.fromEntries(payloads.map((p) => [p.scriptName, p]));
  expect(byName.backend).toMatchObject({ previewApp: false });
  expect(byName.preview).not.toHaveProperty("previewApp");
  expect(byName.test).not.toHaveProperty("previewApp");
});

test("an explicit app marker in paseo.json overrides the name default", () => {
  const payloads = build({
    backend: { type: "service", command: "node api.js", app: true },
    preview: { type: "service", command: "vite", app: false },
  });
  const byName = Object.fromEntries(payloads.map((p) => [p.scriptName, p]));
  expect(byName.backend).not.toHaveProperty("previewApp");
  expect(byName.preview).toMatchObject({ previewApp: false });
});

test("older and newer peers parse each other's script payloads", () => {
  const old = {
    scriptName: "backend",
    type: "service",
    hostname: "backend",
    port: 3000,
    proxyUrl: null,
    lifecycle: "running",
    health: null,
  };
  // An older host omits the marker: it parses and stays shareable.
  expect(WorkspaceScriptPayloadSchema.parse(old)).not.toHaveProperty("previewApp");
  expect(WorkspaceScriptPayloadSchema.parse({ ...old, previewApp: false }).previewApp).toBe(false);
  // The schema is not strict, so a client built before the field existed strips it instead of
  // failing: its unknown-key behaviour is the same as this schema without the field.
  const withoutField = WorkspaceScriptPayloadSchema.omit({ previewApp: true });
  expect(withoutField.parse({ ...old, previewApp: false })).not.toHaveProperty("previewApp");
});
