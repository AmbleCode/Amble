import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { providerRewindPaths, rewindPreviewRefusal } from "./provider-restore.js";

let root: string;
let project: string;

beforeEach(async () => {
  root = await createTempDir("provider-restore-", { cleanup: "manual" });
  project = join(root, "project");
  await mkdir(join(project, "src"), { recursive: true });
  await mkdir(join(root, "elsewhere"));
  await writeFile(join(project, "src", "a.txt"), "a");
});
afterEach(async () => {
  await removeTempDir(root);
});

describe("files a provider would rewind", () => {
  it("names present and missing files relative to the project", async () => {
    await expect(
      providerRewindPaths(project, [join(project, "src", "a.txt"), "src/new.txt"]),
    ).resolves.toEqual(["src/a.txt", "src/new.txt"]);
  });

  it("refuses a file outside the project or behind a link", async () => {
    // A junction needs no special right on Windows.
    await symlink(join(root, "elsewhere"), join(project, "linked"), "junction");
    for (const file of [join(root, "elsewhere", "x"), "../x", "linked/x", project]) {
      await expect(providerRewindPaths(project, [file])).rejects.toThrow("REWIND_OUTSIDE_PROJECT");
    }
  });

  it("passes on which file could not be checked, and says when a provider has no preview", () => {
    expect(
      rewindPreviewRefusal(new Error("REWIND_FILE_UNVERIFIABLE: Amble cannot check a.py: why.")),
    ).toBe("REWIND_PREVIEW_UNAVAILABLE: Amble cannot check a.py: why. Nothing was restored.");
    expect(rewindPreviewRefusal(new Error("REWIND_NO_PREVIEW"))).toBe(
      "REWIND_PREVIEW_UNAVAILABLE: Amble cannot preview file changes for this provider. Nothing was restored.",
    );
  });

  it("says why a review was refused without the provider's own text", () => {
    expect(rewindPreviewRefusal(new Error("REWIND_UNTRACKED_CHANGES"))).toBe(
      "REWIND_PREVIEW_UNAVAILABLE: This project has new files that Git does not track yet. Nothing was restored.",
    );
    expect(rewindPreviewRefusal(new Error("secret detail"))).toBe(
      "REWIND_PREVIEW_UNAVAILABLE: Amble cannot check the files for this chat. Nothing was restored.",
    );
  });
});

type Authorize = (files: string[] | null) => Promise<void>;

/** The manager step on its own: what it asks, calls and leaves untouched. */
function providerStep(session: object, mode: "files" | "both", authorize: Authorize) {
  const abandonRewind = vi.fn(async () => undefined);
  const rewindConversation = vi.fn(async () => "retired" as const);
  const intent = mode === "both" ? { id: "intent" } : null;
  const run = (
    AgentManager.prototype as unknown as {
      rewindWithProvider: (...args: unknown[]) => Promise<string>;
    }
  ).rewindWithProvider.call(
    { timeline: { abandonRewind }, rewindConversation },
    { id: "agent", session },
    intent,
    { providerMessageId: "message", mode },
    authorize,
  );
  return { run, abandonRewind, rewindConversation };
}

describe("choosing the provider's own file rewind", () => {
  const ownRewind = () => ({
    capabilities: { supportsRewindFiles: true, supportsRewindBoth: true },
    listProviderRewindFiles: vi.fn(async () => ["src/a.txt"]),
    revertFilesWithProvider: vi.fn(async () => undefined),
    invalidateRewindCoverage: vi.fn(),
  });

  it("checks the listed files before the provider changes any", async () => {
    const session = ownRewind();
    const authorize = vi.fn(async () => {
      expect(session.revertFilesWithProvider).not.toHaveBeenCalled();
    });
    const step = providerStep(session, "both", authorize);
    await step.run;
    expect(authorize).toHaveBeenCalledWith(["src/a.txt"]);
    expect(session.revertFilesWithProvider).toHaveBeenCalledOnce();
    expect(step.rewindConversation).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      providerMessageId: "message",
      mode: "conversation",
    });
  });

  it("changes nothing when the check refuses", async () => {
    const session = ownRewind();
    const step = providerStep(session, "both", async () => {
      throw new Error("REWIND_ACCESS_DENIED");
    });
    await expect(step.run).rejects.toThrow("REWIND_ACCESS_DENIED");
    expect(session.revertFilesWithProvider).not.toHaveBeenCalled();
    expect(step.rewindConversation).not.toHaveBeenCalled();
    expect(step.abandonRewind).toHaveBeenCalledOnce();
  });

  it("uses a provider's native rewind where it has no file list", async () => {
    const revertBoth = vi.fn(async () => undefined);
    const authorize = vi.fn(async () => undefined);
    const step = providerStep(
      { capabilities: { supportsRewindBoth: true }, revertBoth },
      "both",
      authorize,
    );
    await step.run;
    expect(authorize).toHaveBeenCalledWith(null);
    expect(step.rewindConversation).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      providerMessageId: "message",
      mode: "both",
    });
  });

  it("refuses a provider that cannot rewind files", async () => {
    const revertFiles = vi.fn(async () => undefined);
    const step = providerStep(
      { capabilities: { supportsRewindFiles: false }, revertFiles },
      "files",
      async () => undefined,
    );
    await expect(step.run).rejects.toThrow("does not support rewinding files");
    expect(revertFiles).not.toHaveBeenCalled();
  });
});
