import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { prepareCopilotInstructions } from "../../providers/provider-instruction-delivery/index.js";
import { AMBLE_CAPABILITY_INSTRUCTIONS, AMBLE_FILE_PATH_REQUEST_RULE } from "./index.js";

test("the built-in Amble routing map can use the native instruction channel without importing files", async () => {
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

test("a request to download or send a file defaults to its path, not a transfer", () => {
  expect(AMBLE_CAPABILITY_INSTRUCTIONS).toContain(AMBLE_FILE_PATH_REQUEST_RULE);
  const rule = AMBLE_FILE_PATH_REQUEST_RULE;
  for (const required of [
    "download, send, share, link, bring or get a file",
    "absolute path",
    "project-relative path",
    "clickable file reference",
    "name the computer",
    "SHA-256",
    "Files/Download UI",
    "Do not start servers or listeners, open ports",
    "Tailscale/Taildrop",
    "upload to cloud, GitHub or public hosts, publish or email",
    "unless they explicitly ask for that method",
    "needs explicit approval",
  ]) {
    expect(rule).toContain(required);
  }
  // Copilot's file channel refuses prepared text containing a raw at sign.
  expect(AMBLE_CAPABILITY_INSTRUCTIONS).not.toContain("@");
  // Existing guidance stays intact next to the rule.
  expect(AMBLE_CAPABILITY_INSTRUCTIONS).toContain(
    "direct agent download is unavailable until original-agent file authority survives token issuance and egress.",
  );
});
