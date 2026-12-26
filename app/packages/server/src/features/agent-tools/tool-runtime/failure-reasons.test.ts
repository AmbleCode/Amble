import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { downloadVerified } from "./source.js";
import { runInstallCommand } from "./runtime.js";
import { installFailureReason, npmFailureReason } from "./errors.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

test.each([401, 403, 404, 407, 429, 500, 503])(
  "download HTTP %i keeps a safe reason without changing the existing error code",
  async (status) => {
    const fetcher = vi.fn(async () => new Response("private server response", { status }));
    await expect(
      downloadVerified(
        "https://example.test/fixed",
        "0".repeat(64),
        new AbortController().signal,
        undefined,
        fetcher,
      ),
    ).rejects.toMatchObject({ code: "TOOL_RUNTIME_DOWNLOAD", reason: `E${status}` });
  },
);

test.each(["ENOTFOUND", "ECONNRESET", "CERT_HAS_EXPIRED", "UND_ERR_CONNECT_TIMEOUT"])(
  "fetch cause %s survives wrapping without its message",
  async (code) => {
    const fetcher = vi.fn(async () => {
      throw new TypeError("private URL", { cause: Object.assign(new Error("secret"), { code }) });
    });
    await expect(
      downloadVerified(
        "https://example.test/fixed",
        "0".repeat(64),
        new AbortController().signal,
        undefined,
        fetcher,
      ),
    ).rejects.toMatchObject({ message: "TOOL_RUNTIME_DOWNLOAD", reason: code });
  },
);

test("only known machine codes are recognized", () => {
  expect(installFailureReason({ code: "private path", cause: { code: "ENOSPC" } })).toBe("ENOSPC");
  expect(installFailureReason(new DOMException("timed out", "TimeoutError"))).toBe("ETIMEDOUT");
  expect(npmFailureReason("npm error code ENOSPC")).toBe("ENOSPC");
  expect(npmFailureReason("npm ERR! code EINTEGRITY")).toBe("EINTEGRITY");
  for (const line of [
    "private ENOSPC",
    "npm error code secret",
    "npm error code EACCES private-path",
  ])
    expect(npmFailureReason(line)).toBeUndefined();
});

test.each(["ENOSPC", "EACCES", "ENOTFOUND", "EINTEGRITY"])(
  "a real child exit preserves npm %s across stderr chunks",
  async (code) => {
    const root = await createTempDir("amble-install-error-", { cleanup: "manual" });
    roots.push(root);
    await mkdir(path.join(root, ".amble"));
    await expect(
      runInstallCommand({
        root,
        executable: process.execPath,
        args: [
          "-e",
          `process.stderr.write('private output\\nnpm error co'); setTimeout(() => { process.stderr.write('de ${code}\\n'); process.exitCode = 1; }, 20)`,
        ],
        env: process.env,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      code: "TOOL_RUNTIME_SETUP",
      reason: code,
      message: "TOOL_RUNTIME_SETUP",
    });
    expect(await readFile(path.join(root, ".amble", "setup.log"), "utf8")).toContain(
      "private output",
    );
  },
);

test("cancellation retains its existing code even when npm reported another error", async () => {
  const abort = new AbortController();
  abort.abort();
  await expect(
    downloadVerified(
      "https://example.test/fixed",
      "0".repeat(64),
      abort.signal,
      undefined,
      vi.fn(async () => {
        throw new Error("private");
      }),
    ),
  ).rejects.toMatchObject({ code: "TOOL_RUNTIME_CANCELLED" });
});
