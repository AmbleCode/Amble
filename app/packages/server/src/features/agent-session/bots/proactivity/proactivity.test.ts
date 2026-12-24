import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { botsAssistantSystemPrompt } from "../agent-tools/tools.js";
import { PROACTIVITY_GUIDANCE } from "../agent-tools/proactivity-guidance.js";
import { PROACTIVITY_SETTINGS_GUIDANCE, PROACTIVITY_TOOL } from "./guidance.js";
import { DEFAULT_PROACTIVITY_SETTINGS, ProactivitySettingsStore } from "./settings.js";
import { registerProactivityTool } from "./tool.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const home = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "amble-proactivity-"));
  dirs.push(dir);
  return dir;
};

describe("proactivity settings guidance", () => {
  test("every Bot's prompt carries it, after the proactivity wording and before its instructions", () => {
    const prompt = botsAssistantSystemPrompt("Watch my invoices.");
    expect(prompt).toContain(PROACTIVITY_SETTINGS_GUIDANCE);
    expect(prompt.indexOf(PROACTIVITY_GUIDANCE)).toBeLessThan(
      prompt.indexOf(PROACTIVITY_SETTINGS_GUIDANCE),
    );
    expect(prompt.indexOf(PROACTIVITY_SETTINGS_GUIDANCE)).toBeLessThan(
      prompt.indexOf("Watch my invoices."),
    );
  });

  test("names the settings tool and keeps Amble's approvals in charge", () => {
    expect(PROACTIVITY_SETTINGS_GUIDANCE).toContain(PROACTIVITY_TOOL);
    expect(PROACTIVITY_SETTINGS_GUIDANCE).toContain("never widen what Amble lets you do");
  });

  test("does not repeat the proactivity wording, which lives in the protocol package", () => {
    expect(PROACTIVITY_SETTINGS_GUIDANCE).not.toContain("three aims");
    expect(PROACTIVITY_SETTINGS_GUIDANCE).not.toContain("If nothing earns a message");
  });
});

describe("proactivity settings", () => {
  test("default when nothing is saved, and updates keep fields left out", async () => {
    const store = new ProactivitySettingsStore(home());
    expect(await store.get()).toEqual(DEFAULT_PROACTIVITY_SETTINGS);
    await store.update({ wantsToHear: ["flight changes"], style: "short" });
    const next = await store.update({ doNotWantToHear: ["newsletters"] });
    expect(next).toMatchObject({
      enabled: true,
      wantsToHear: ["flight changes"],
      doNotWantToHear: ["newsletters"],
      style: "short",
    });
  });

  test("survives a restart and refuses oversized lists", async () => {
    const dir = home();
    await new ProactivitySettingsStore(dir).update({ enabled: false });
    expect((await new ProactivitySettingsStore(dir).get()).enabled).toBe(false);
    await expect(
      new ProactivitySettingsStore(dir).update({
        wantsToHear: Array.from({ length: 21 }, (_, i) => `item ${i}`),
      }),
    ).rejects.toThrow();
  });

  test("the tool reads and saves through the store", async () => {
    const store = new ProactivitySettingsStore(home());
    let handler: ((input: unknown, ctx: never) => Promise<{ structuredContent?: unknown }>) | null =
      null;
    registerProactivityTool({
      store,
      registerTool: (name, _config, run) => {
        expect(name).toBe(PROACTIVITY_TOOL);
        handler = run as typeof handler;
      },
    });
    const saved = await handler!({ action: "update", enabled: false }, {} as never);
    expect(saved.structuredContent).toMatchObject({ ok: true, settings: { enabled: false } });
    const read = await handler!({ action: "get" }, {} as never);
    expect(read.structuredContent).toMatchObject({ settings: { enabled: false } });
  });
});
