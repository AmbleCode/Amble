import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { codexAppServerTurnInputFromPrompt } from "../../../server/agent/providers/codex-app-server-agent.js";
import { InputImageStaging } from "./input-staging.js";
import { unsupportedImageStagingFiles } from "./staging-files.js";

const data =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
const prompt = [{ type: "image" as const, mimeType: "image/png", data }];
let home: string;

beforeAll(() => {
  home = createTempDirSync("amble-codex-image-", { cleanup: "manual" });
  // Any of these names the daemon home, so all three must point away from the real one.
  for (const name of ["AMBLE_HOME", "LYRE_HOME", "PASEO_HOME"]) vi.stubEnv(name, home);
});

afterAll(() => {
  vi.unstubAllEnvs();
  removeTempDirSync(home);
});

async function sendThrough(owner: InputImageStaging): Promise<void> {
  const lease = owner.open(prompt);
  const [input] = await codexAppServerTurnInputFromPrompt(prompt, createTestLogger(), lease);
  if (input?.type !== "localImage") throw new Error(`Expected a local image: ${input?.type}`);
  expect(path.dirname(input.path)).toBe(path.join(home, "paseo-attachments"));
  expect(fs.readFileSync(input.path)).toEqual(Buffer.from(data, "base64"));
  if (process.platform !== "win32") {
    expect(fs.statSync(input.path).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(input.path)).mode & 0o777).toBe(0o700);
  }
  lease.dispose();
  owner.dispose();
}

test("a Codex picture is written as Paseo writes it where there are no private files", async () => {
  await sendThrough(new InputImageStaging({ files: unsupportedImageStagingFiles }));
});

// The host's own platform choice, with nothing substituted.
test.runIf(process.platform === "linux")("a Linux host sends Codex a picture", async () => {
  await sendThrough(new InputImageStaging({ rootDirectory: path.join(home, "staging") }));
});

test("a revoked send writes no picture for Codex", async () => {
  const owner = new InputImageStaging({ files: unsupportedImageStagingFiles });
  const delivery = new AbortController();
  const lease = owner.open(prompt, { signal: delivery.signal });
  delivery.abort();
  await expect(
    codexAppServerTurnInputFromPrompt(prompt, createTestLogger(), lease),
  ).rejects.toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  owner.dispose();
});
