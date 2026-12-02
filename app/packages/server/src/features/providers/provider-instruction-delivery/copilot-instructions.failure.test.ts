import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import { prepareCopilotInstructions } from "./index.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return {
    ...actual,
    mkdtemp: vi.fn(actual.mkdtemp),
    rm: vi.fn(actual.rm),
    writeFile: vi.fn(actual.writeFile),
  };
});

test("a failed exclusive write removes its private directory and reports no source/path details", async () => {
  vi.mocked(writeFile).mockRejectedValueOnce(new Error("secret source and private absolute path"));
  const prepare = prepareCopilotInstructions({ commandIsNative: true, args: [] });
  const result = prepare({ systemPrompt: "HOST_POLICY", env: {} });
  await expect(result).rejects.toMatchObject({ code: "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED" });
  await expect(result).rejects.toThrow("Amble could not prepare Copilot instructions");
  const directory = await vi.mocked(mkdtemp).mock.results[0]!.value;
  expect(rm).toHaveBeenCalledWith(directory, { recursive: true, force: true });
  await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
});

test.each([
  "@../outside-policy",
  "Inline @/private/file",
  "- @C:/private/file",
  "> @~/private/file",
  "Policy\r\n@../outside-policy\r\n",
  "Contact owner@example.invalid",
])("loader-active or unqualified @ syntax creates no file or overlay: %s", async (text) => {
  const before = {
    directories: vi.mocked(mkdtemp).mock.calls.length,
    writes: vi.mocked(writeFile).mock.calls.length,
  };
  const input = {
    systemPrompt: text,
    daemonAppendSystemPrompt: "HOST_POLICY",
    env: { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: "saved" },
  };
  const original = structuredClone(input);
  const prepared = await prepareCopilotInstructions({ commandIsNative: true, args: [] })(input);
  expect(prepared.report).toMatchObject({
    channel: "unsupported",
    diagnostic: "PROVIDER_INSTRUCTIONS_FILE_SYNTAX_UNSUPPORTED",
  });
  expect(prepared.env).toEqual({});
  expect(input).toEqual(original);
  expect(vi.mocked(mkdtemp).mock.calls).toHaveLength(before.directories);
  expect(vi.mocked(writeFile).mock.calls).toHaveLength(before.writes);
  await prepared.dispose();
});
