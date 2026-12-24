// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let materializeProviderImage: typeof import("./provider-image-output.js").materializeProviderImage;

describe.skipIf(process.platform === "win32")("materializeProviderImage", () => {
  const originalAmbleHome = process.env.AMBLE_HOME;
  let testHome: string | null = null;

  beforeEach(async () => {
    testHome = createTempDirSync("amble-provider-images-posix-", { cleanup: "manual" });
    process.env.AMBLE_HOME = testHome;
    vi.resetModules();
    ({ materializeProviderImage } = await import("./provider-image-output.js"));
  });

  afterEach(() => {
    if (originalAmbleHome === undefined) {
      delete process.env.AMBLE_HOME;
    } else {
      process.env.AMBLE_HOME = originalAmbleHome;
    }
    if (testHome) {
      removeTempDirSync(testHome);
      testHome = null;
    }
  });

  test("writes image attachments under a private directory in the amble home", async () => {
    const materialized = await materializeProviderImage({
      data: "YWJjMTIz",
      mimeType: "image/png",
    });
    const attachmentDir = path.dirname(materialized.path);

    // Exactly "amble-attachments" — no mkdtemp suffix. The old per-process temp
    // directory is what let the OS reap these images out from under the app.
    expect(path.basename(attachmentDir)).toBe("amble-attachments");
    expect(attachmentDir).toBe(path.join(testHome as string, "amble-attachments"));
    expect(existsSync(materialized.path)).toBe(true);
    expect(statSync(attachmentDir).mode & 0o777).toBe(0o700);
    expect(statSync(materialized.path).mode & 0o777).toBe(0o600);
  });
  test("rejects a cached attachment directory replaced with a symlink", async () => {
    const image = { data: "c3ltbGluayByZWdyZXNzaW9u", mimeType: "image/png" };
    const first = await materializeProviderImage(image);
    const dir = path.dirname(first.path);
    const target = createTempDirSync("amble-image-symlink-test-", { cleanup: "manual" });
    const targetFile = path.join(target, path.basename(first.path));
    try {
      rmSync(dir, { recursive: true });
      writeFileSync(targetFile, "symlink target");
      symlinkSync(target, dir, "dir");

      await expect(materializeProviderImage(image)).rejects.toThrow();
      expect(readFileSync(targetFile, "utf8")).toBe("symlink target");
    } finally {
      removeTempDirSync(target);
    }
  });
});
