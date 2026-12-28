import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { prepareCopilotInstructions } from "../../providers/provider-instruction-delivery/index.js";
import { AMBLE_CAPABILITY_INSTRUCTIONS, AMBLE_FILE_PATH_REQUEST_RULE } from "./index.js";
import { AMBLE_PRODUCT_LANGUAGE_INSTRUCTIONS } from "../../knowledge-and-memory/project-instructions/design-document.js";

test("the short Amble instructions can use the native instruction channel without importing files", async () => {
  const prepared = await prepareCopilotInstructions({ commandIsNative: true, args: [] })({
    daemonAppendSystemPrompt: AMBLE_CAPABILITY_INSTRUCTIONS,
    env: {},
  });
  const directory = prepared.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS;
  try {
    expect(prepared.report.status).toBe("configured");
    expect(directory).toBeTruthy();
    expect(await readFile(path.join(directory!, "AGENTS.md"), "utf8")).toBe(
      AMBLE_CAPABILITY_INSTRUCTIONS,
    );
    expect(prepared.report.nativeConsumption).toBe("unverified");
    expect(prepared.report.sameTurnCompaction).toBe("unverified");
  } finally {
    await prepared.dispose();
  }
  await expect(access(directory!)).rejects.toMatchObject({ code: "ENOENT" });
});

test("default instructions stay short and retain the file-path rule", () => {
  expect(AMBLE_CAPABILITY_INSTRUCTIONS).toContain(AMBLE_FILE_PATH_REQUEST_RULE);
  expect(AMBLE_FILE_PATH_REQUEST_RULE).toContain("absolute file path");
  expect(AMBLE_FILE_PATH_REQUEST_RULE).toContain(
    "do not start servers, transfer or upload unless explicitly asked",
  );
  const instructions = [AMBLE_PRODUCT_LANGUAGE_INSTRUCTIONS, AMBLE_CAPABILITY_INSTRUCTIONS].join(
    "\n\n",
  );
  expect(instructions.length).toBeLessThan(350);
  expect(instructions).toContain("Amble");
  expect(instructions).not.toContain("formerly");
  // Copilot's native file channel rejects an at sign.
  expect(instructions).not.toContain("@");
});
