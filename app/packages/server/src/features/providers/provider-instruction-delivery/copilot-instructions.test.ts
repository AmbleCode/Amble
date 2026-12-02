import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { prepareCopilotInstructions, providerInstructionDelivery } from "./index.js";

describe("Copilot native instruction configuration", () => {
  test("retains exact prepared guidance without a skill, preserves directories, and owns cleanup", async () => {
    const input = {
      systemPrompt: "User instructions\n\nProject design guidance from Design.md.\nPROJECT_POLICY",
      daemonAppendSystemPrompt: "HOST_POLICY\nAmble tools/runtime map: use existing Publish owner.",
      env: { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: "first,second", COPILOT_HOME: "selected-account" },
    };
    const snapshot = structuredClone(input);
    const prepare = prepareCopilotInstructions({ commandIsNative: true, args: ["--acp"] });
    const first = await prepare(input);
    const second = await prepare({ ...input, systemPrompt: "REFRESHED_PROJECT_POLICY" });
    const directory = first.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS!.split(",").at(-1)!;
    const secondDirectory = second.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS!.split(",").at(-1)!;
    try {
      expect(input).toEqual(snapshot);
      expect(first.env).toEqual({ COPILOT_CUSTOM_INSTRUCTIONS_DIRS: `first,second,${directory}` });
      expect(secondDirectory).not.toBe(directory);
      expect(await readFile(path.join(directory, "AGENTS.md"), "utf8")).toBe(
        `${input.systemPrompt}\n\n${input.daemonAppendSystemPrompt}`,
      );
      expect(await readFile(path.join(secondDirectory, "AGENTS.md"), "utf8")).toBe(
        `REFRESHED_PROJECT_POLICY\n\n${input.daemonAppendSystemPrompt}`,
      );
      expect(first.report).toMatchObject({
        channel: "native-custom-instruction-directory",
        status: "configured",
        nativeConsumption: "unverified",
        sameTurnCompaction: "unverified",
      });
      expect(JSON.stringify(first.report)).not.toContain(directory);
      expect(JSON.stringify(first.report)).not.toContain("HOST_POLICY");
    } finally {
      await first.dispose();
      await first.dispose();
      await second.dispose();
    }
    await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(access(secondDirectory)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test.each([
    { commandIsNative: false, args: [], diagnostic: "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED" },
    {
      commandIsNative: true,
      args: ["--no-custom-instructions"],
      diagnostic: "PROVIDER_INSTRUCTIONS_DISABLED",
    },
  ])(
    "keeps unsupported/disabled native launch truthful: $diagnostic",
    async ({ diagnostic, ...options }) => {
      const prepared = await prepareCopilotInstructions(options)({
        systemPrompt: "PROJECT_POLICY",
        daemonAppendSystemPrompt: "HOST_POLICY",
        env: {},
      });
      expect(prepared.env).toEqual({});
      expect(prepared.report).toMatchObject({ channel: "unsupported", diagnostic });
      await prepared.dispose();
    },
  );

  test.skipIf(process.platform !== "win32")(
    "preserves effective Windows mixed-case instruction environment",
    async () => {
      const prepared = await prepareCopilotInstructions({ commandIsNative: true, args: [] })({
        systemPrompt: "PROJECT_POLICY",
        env: { Copilot_Custom_Instructions_Dirs: "effective-existing" },
      });
      try {
        expect(prepared.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS).toMatch(/^effective-existing,/);
      } finally {
        await prepared.dispose();
      }
    },
  );

  test("never upgrades a plugin boundary or generic ACP to native/compaction proof", () => {
    expect(providerInstructionDelivery("plugin-session-config")).toMatchObject({
      status: "provider-owned",
      nativeConsumption: "unverified",
      sameTurnCompaction: "unverified",
    });
    expect(
      providerInstructionDelivery("unsupported", "PROVIDER_INSTRUCTIONS_UNSUPPORTED"),
    ).toMatchObject({
      status: "unsupported",
      diagnostic: "PROVIDER_INSTRUCTIONS_UNSUPPORTED",
    });
  });
});
