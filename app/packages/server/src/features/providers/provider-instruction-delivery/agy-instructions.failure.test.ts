import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { prepareAgyInstructions } from "./index.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return {
    ...actual,
    mkdtemp: vi.fn(actual.mkdtemp),
    rm: vi.fn(actual.rm),
    writeFile: vi.fn(actual.writeFile),
  };
});

afterEach(() => vi.clearAllMocks());

test.each([
  { commandIsNative: true, accountForkContext: undefined },
  { commandIsNative: true, accountForkContext: "" },
  { commandIsNative: false, accountForkContext: "SAVED_HISTORY" },
])("unsupported handoff creates no directory or files: %j", async (input) => {
  const prepared = await prepareAgyInstructions(input)({
    ...input,
    daemonAppendSystemPrompt: "HOST_POLICY",
    env: {},
  });
  expect(prepared.report).toMatchObject({
    channel: "unsupported",
    diagnostic: "PROVIDER_INSTRUCTIONS_UNSUPPORTED",
  });
  expect(prepared.args).toBeUndefined();
  expect(mkdtemp).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
  await prepared.dispose();
  expect(rm).not.toHaveBeenCalled();
});

test.each([1, 2])(
  "failed write %i removes even a partially prepared directory",
  async (failedWrite) => {
    const realWrite = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    if (failedWrite === 2) vi.mocked(writeFile).mockImplementationOnce(realWrite.writeFile);
    vi.mocked(writeFile).mockRejectedValueOnce(
      new Error("secret source and private absolute path"),
    );
    const result = prepareAgyInstructions({ commandIsNative: true })({
      accountForkContext: "SAVED_HISTORY",
      env: {},
    });
    await expect(result).rejects.toMatchObject({
      code: "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED",
    });
    await expect(result).rejects.toThrow(
      "PROVIDER_INSTRUCTIONS_PREPARATION_FAILED: Amble could not prepare AGY history. Retry the session.",
    );
    const directory = await vi.mocked(mkdtemp).mock.results[0]!.value;
    expect(rm).toHaveBeenCalledWith(directory, { recursive: true, force: true });
    await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test("both writes are exclusive and private; a cleanup failure is typed and retryable", async () => {
  const prepared = await prepareAgyInstructions({ commandIsNative: true })({
    accountForkContext: "SAVED_HISTORY",
    env: {},
  });
  const directory = prepared.args![1]!;
  try {
    expect(writeFile).toHaveBeenCalledTimes(2);
    for (const call of vi.mocked(writeFile).mock.calls) {
      expect(call[2]).toEqual({ encoding: "utf8", flag: "wx", mode: 0o600 });
    }
    vi.mocked(rm).mockRejectedValueOnce(new Error("secret path"));
    const result = prepared.dispose();
    await expect(result).rejects.toMatchObject({ code: "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED" });
    await expect(result).rejects.toThrow(
      "PROVIDER_INSTRUCTIONS_CLEANUP_FAILED: Amble could not remove temporary AGY history. Retry closing the session.",
    );
    await access(directory);
  } finally {
    await prepared.dispose();
  }
  await expect(access(directory)).rejects.toMatchObject({ code: "ENOENT" });
});
