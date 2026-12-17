// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "vitest";
import { isGrokAcpCommand } from "../../../server/agent/providers/grok-acp-command.js";
import { prepareGrokInstructions } from "./index.js";

test("Grok's documented ACP session metadata channel carries exact prepared guidance", async () => {
  const input = {
    systemPrompt: "Amble Bot instructions: review the inbox.",
    daemonAppendSystemPrompt: "HOST_POLICY\nUse Amble tools.",
    env: {},
  };
  const snapshot = structuredClone(input);
  const prepared = await prepareGrokInstructions({ commandIsNative: true })(input);
  expect(input).toEqual(snapshot);
  expect(prepared.env).toEqual({});
  expect(prepared.args).toBeUndefined();
  expect(prepared.sessionMeta).toEqual({
    rules: `${input.systemPrompt}\n\n${input.daemonAppendSystemPrompt}`,
  });
  expect(prepared.report).toMatchObject({
    version: 1,
    channel: "native-session-meta",
    status: "configured",
    scope: "session",
    nativeConsumption: "unverified",
    sameTurnCompaction: "unverified",
  });
  expect(JSON.stringify(prepared.report)).not.toContain("HOST_POLICY");
  await prepared.dispose();
});

test("a refreshed session prepares fresh rules independently", async () => {
  const prepare = prepareGrokInstructions({ commandIsNative: true });
  const first = await prepare({ systemPrompt: "FIRST", env: {} });
  const second = await prepare({ systemPrompt: "SECOND", env: {} });
  expect(first.sessionMeta).toEqual({ rules: "FIRST" });
  expect(second.sessionMeta).toEqual({ rules: "SECOND" });
  await first.dispose();
  await second.dispose();
});

test.each([{ commandIsNative: false, diagnostic: "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED" }])(
  "wrapper or non-native command stays unsupported: $diagnostic",
  async ({ diagnostic, commandIsNative }) => {
    const prepared = await prepareGrokInstructions({ commandIsNative })({
      systemPrompt: "PROJECT_POLICY",
      daemonAppendSystemPrompt: "HOST_POLICY",
      env: {},
    });
    expect(prepared.env).toEqual({});
    expect(prepared.sessionMeta).toBeUndefined();
    expect(prepared.report).toMatchObject({ channel: "unsupported", diagnostic });
    await prepared.dispose();
  },
);

test("empty guidance produces no rules and reports unsupported", async () => {
  const prepared = await prepareGrokInstructions({ commandIsNative: true })({
    systemPrompt: "   ",
    daemonAppendSystemPrompt: "",
    env: {},
  });
  expect(prepared.sessionMeta).toBeUndefined();
  expect(prepared.report).toMatchObject({
    channel: "unsupported",
    diagnostic: "PROVIDER_INSTRUCTIONS_UNSUPPORTED",
  });
  await prepared.dispose();
});

test.each([
  [["grok", "agent", "stdio"], true],
  [["C:/Users/Owner/.grok/bin/grok.exe", "agent", "--always-approve", "stdio"], true],
  [["GROK", "agent", "serve"], false],
  [["npx", "grok", "agent", "stdio"], false],
  [["grok-wrapper", "agent", "stdio"], false],
  [["agy", "acp"], false],
])("recognizes only native Grok ACP launches: %s", (command, expected) => {
  expect(isGrokAcpCommand(command)).toBe(expected);
});
