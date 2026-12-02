import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  protocolValidationNativeExternal,
  protocolValidationNativeFiles,
} from "../../../../scripts/vitest-protocol-native";
import * as canonical from "@getpaseo/protocol/messages";
import { sessionOutboundMessageOptions } from "@getpaseo/protocol/validation/ws-outbound-envelope";
import { SessionOutboundMessageValidators } from "@getpaseo/protocol/generated/validation/ws-outbound.aot";
import { validateWSOutboundMessage } from "@getpaseo/protocol/validation/ws-outbound";

const distRoot = fileURLToPath(new URL("../../../protocol/dist/", import.meta.url));
const selected = new Set<string>(protocolValidationNativeFiles);
const external = protocolValidationNativeExternal(distRoot);
const matches = (id: string) => external.some((pattern) => pattern.test(id));

describe("real compiled protocol under the canonical Node test configuration", () => {
  it("matches only exact compiled closure paths", () => {
    expect(selected.size).toBe(protocolValidationNativeFiles.length);
    for (const file of selected) {
      expect(matches(path.resolve(distRoot, file).replaceAll("\\", "/"))).toBe(true);
      expect(matches(pathToFileURL(path.resolve(distRoot, file)).href)).toBe(true);
    }
    for (const candidate of [
      path.resolve(distRoot, "../src/messages.ts"),
      path.resolve(distRoot, "plugin-requirements.js"),
      path.resolve(distRoot, "messages.js.test.ts"),
      `${path.resolve(distRoot, "messages.js")}?raw`,
      path.resolve(distRoot, "../../other/dist/messages.js"),
    ])
      expect(matches(candidate.replaceAll("\\", "/"))).toBe(false);
  });

  it("keeps every selected public entry and exact compiled path in one module cache", async () => {
    for (const file of selected) {
      const publicEntry = await import(`@getpaseo/protocol/${file.slice(0, -3)}`);
      const compiledEntry = await import(pathToFileURL(path.resolve(distRoot, file)).href);
      expect(Object.keys(publicEntry).sort()).toEqual(Object.keys(compiledEntry).sort());
      for (const key of Object.keys(publicEntry)) expect(publicEntry[key]).toBe(compiledEntry[key]);
    }
  });

  it("retains exact canonical schema options and all generated message validators", () => {
    expect(sessionOutboundMessageOptions).toBe(canonical.SessionOutboundMessageSchema.options);
    const tags = sessionOutboundMessageOptions.map((option) => option.shape.type.value);
    expect(tags.length).toBeGreaterThan(0);
    expect(Object.keys(SessionOutboundMessageValidators).sort()).toEqual([...tags].sort());
  });

  it("keeps the explicit list closed over actual relative ESM imports", async () => {
    for (const file of selected) {
      const source = await readFile(path.resolve(distRoot, file), "utf8");
      expect(source).not.toMatch(/\bimport\s*\(/);
      const statements = source.matchAll(/^import\s+[^;]*?;|^export\s+(?:\{|\*)[^;]*?;/gm);
      for (const [statement] of statements) {
        const imported = statement.match(/(?:from\s+|^import\s*)["']([^"']+)["']/)?.[1];
        if (!imported?.startsWith(".")) continue;
        const target = path.resolve(distRoot, path.dirname(file), imported);
        expect(selected.has(path.relative(distRoot, target).replaceAll("\\", "/"))).toBe(true);
      }
    }
  });

  it("keeps real valid and malformed wire validation", () => {
    const valid = { type: "pong" };
    expect(validateWSOutboundMessage(valid)).toEqual({
      ...canonical.WSOutboundMessageSchema.safeParse(valid),
      skipped: [],
    });
    expect(validateWSOutboundMessage(valid).success).toBe(true);
    for (const value of [
      null,
      {},
      { type: "not-a-wire-type" },
      { type: "session", message: { type: "not-a-session-type" } },
      { type: "session", message: { type: "agent_update", payload: null } },
    ]) {
      expect(validateWSOutboundMessage(value).success).toBe(false);
      expect(canonical.WSOutboundMessageSchema.safeParse(value).success).toBe(false);
    }
  });

  it("retains the strict canonical local-publish response boundary", () => {
    const message = {
      type: "publish.local.response",
      payload: {
        requestId: "native-loading",
        workspaceId: "workspace",
        operation: "inspect",
        snapshot: { workspaceId: "workspace", revision: 0, apps: [], suggestions: [] },
      },
    };
    const valid = { type: "session", message };
    expect(validateWSOutboundMessage(valid).success).toBe(true);
    expect(canonical.WSOutboundMessageSchema.safeParse(valid).success).toBe(true);
    for (const invalid of [
      { ...message, unexpected: true },
      { ...message, payload: { ...message.payload, unexpected: true } },
    ]) {
      const value = { type: "session", message: invalid };
      expect(validateWSOutboundMessage(value).success).toBe(false);
      expect(canonical.WSOutboundMessageSchema.safeParse(value).success).toBe(false);
    }
  });

  it("retains malformed denials for privileged response families", () => {
    for (const type of [
      "publish.local.response",
      "preview.viewer-app.response",
      "git.tools.read.response",
      "manager.response",
      "paired.devices.response",
    ]) {
      const value = { type: "session", message: { type, payload: { unexpected: true } } };
      expect(validateWSOutboundMessage(value).success).toBe(false);
      expect(canonical.WSOutboundMessageSchema.safeParse(value).success).toBe(false);
    }
  });
});
