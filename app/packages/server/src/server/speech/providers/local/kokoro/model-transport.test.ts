import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KokoroSource } from "./model-assets.js";

vi.mock("../../../../../utils/spawn.js", () => ({ spawnProcess: vi.fn() }));
import { spawnProcess } from "../../../../../utils/spawn.js";
import {
  downloadKokoroFiles,
  extractKokoroMember,
  readKokoroArchiveMembers,
} from "./model-transport.js";

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.mocked(spawnProcess).mockReset();
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});
async function staging() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-kokoro-transport-"));
  directories.push(directory);
  return directory;
}
function childWithOutput(output: string | Buffer) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(() => true),
  });
  queueMicrotask(() => {
    child.stdout.end(output);
    child.emit("exit", 0);
  });
  return child as unknown as ReturnType<typeof spawnProcess>;
}
function sourceFor(bytes: Buffer): KokoroSource {
  return {
    schemaVersion: 1,
    modelId: "kokoro-en-v0_19",
    qualification: "qualified",
    archiveUrl: "https://example.invalid/test-fixture",
    archiveSha256: createHash("sha256").update(bytes).digest("hex"),
    files: [
      { name: "tokens.txt", bytes: 3, sha256: createHash("sha256").update("abc").digest("hex") },
    ],
  };
}
describe("Kokoro archive transport with non-executable fixtures", () => {
  it.each([
    "lrwxrwxrwx owner/group 3 date kokoro-en-v0_19/tokens.txt -> other",
    "-rw-r--r-- owner/group 3 date kokoro-en-v0_19/tokens.txt\n-rw-r--r-- owner/group 3 date kokoro-en-v0_19/tokens.txt",
  ])("denies links and duplicate selected members: %s", async (listing) => {
    const bytes = Buffer.from("not an archive: mocked tar");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array(bytes))),
    );
    vi.mocked(spawnProcess).mockImplementation(() => childWithOutput(listing));
    await expect(
      readKokoroArchiveMembers({ source: sourceFor(bytes), staging: await staging() }),
    ).rejects.toThrow("KOKORO_ARCHIVE_MEMBER_INVALID");
  });
  it("denies archive hash mismatch before tar and denies pre-aborted transport", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("wrong bytes")),
    );
    await expect(
      readKokoroArchiveMembers({
        source: sourceFor(Buffer.from("expected")),
        staging: await staging(),
      }),
    ).rejects.toThrow("KOKORO_DOWNLOAD_HASH_MISMATCH");
    expect(spawnProcess).not.toHaveBeenCalled();
    const controller = new AbortController();
    controller.abort();
    await expect(
      readKokoroArchiveMembers({
        source: sourceFor(Buffer.from("expected")),
        staging: await staging(),
        signal: controller.signal,
      }),
    ).rejects.toThrow();
    expect(spawnProcess).not.toHaveBeenCalled();
  });
  it("extracts only the exact selected member with shell disabled and validates bytes", async () => {
    vi.spyOn(os, "platform").mockReturnValue("linux");
    const directory = await staging();
    const file = sourceFor(Buffer.from("archive")).files[0];
    vi.mocked(spawnProcess).mockReturnValue(childWithOutput("abc"));
    await extractKokoroMember({
      archive: path.join(directory, "fixture.tar.bz2"),
      staging: directory,
      modelId: "kokoro-en-v0_19",
      file,
    });
    expect(await readFile(path.join(directory, file.name), "utf8")).toBe("abc");
    expect(spawnProcess).toHaveBeenCalledWith(
      "tar",
      ["xOf", path.join(directory, "fixture.tar.bz2"), "kokoro-en-v0_19/tokens.txt"],
      expect.objectContaining({ shell: false }),
    );
  });
  it.each([
    { platform: "linux", tar: "tar" },
    { platform: "win32", tar: "D:\\Windows\\System32\\tar.exe" },
  ] as const)(
    "lists and extracts the newer model with $tar on $platform",
    async ({ platform, tar }) => {
      vi.spyOn(os, "platform").mockReturnValue(platform);
      vi.stubEnv("SystemRoot", "D:\\Windows");
      vi.stubEnv("PATH", "C:\\Program Files\\Git\\usr\\bin");
      const directory = await staging();
      const bytes = Buffer.from("not an archive: mocked tar");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(new Uint8Array(bytes))),
      );
      const source = { ...sourceFor(bytes), modelId: "kokoro-multi-lang-v1_0" };
      vi.mocked(spawnProcess).mockImplementation(() =>
        childWithOutput("-rw-r--r-- owner/group 3 date kokoro-multi-lang-v1_0/tokens.txt"),
      );
      const archive = await readKokoroArchiveMembers({
        source,
        staging: directory,
      });
      expect(spawnProcess).toHaveBeenCalledWith(
        tar,
        ["tvf", archive],
        expect.objectContaining({ shell: false }),
      );
      vi.mocked(spawnProcess).mockReturnValue(childWithOutput("abc"));
      await extractKokoroMember({
        archive,
        staging: directory,
        modelId: source.modelId,
        file: source.files[0],
      });
      expect(spawnProcess).toHaveBeenLastCalledWith(
        tar,
        ["xOf", archive, "kokoro-multi-lang-v1_0/tokens.txt"],
        expect.objectContaining({ shell: false }),
      );
    },
  );
});

describe("per-file model download", () => {
  const bytes = Buffer.from("test-only member");
  const source = (): KokoroSource => ({
    ...sourceFor(bytes),
    files: [
      {
        name: "voices.bin",
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    ],
  });

  it("writes each pinned file from the pinned revision", async () => {
    const fetched = vi.fn(async (_url: string) => new Response(bytes));
    vi.stubGlobal("fetch", fetched);
    const directory = await staging();
    await downloadKokoroFiles({
      filesBaseUrl: "https://example.invalid/resolve/abc",
      source: source(),
      staging: directory,
    });
    expect(fetched.mock.calls[0][0]).toBe("https://example.invalid/resolve/abc/voices.bin");
    await expect(readFile(path.join(directory, "voices.bin"))).resolves.toEqual(bytes);
  });

  it("refuses changed bytes", async () => {
    vi.stubGlobal("fetch", async () => new Response(Buffer.from("test-only MEMBER")));
    await expect(
      downloadKokoroFiles({
        filesBaseUrl: "https://example.invalid/resolve/abc",
        source: source(),
        staging: await staging(),
      }),
    ).rejects.toThrow("KOKORO_DOWNLOAD_HASH_MISMATCH");
  });
});
