import { execFileSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  AgentLifecycleListener,
  AgentManagerEvent,
} from "../../../server/agent/agent-manager.js";
import {
  deleteScratchFile,
  describeScratchFile,
  isScratchName,
  type ScratchFile,
} from "./scratch.js";
import { ScratchCleanup } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let base: string;
let project: string;
let outside: string;

beforeEach(() => {
  base = realpathSync(createTempDirSync("amble-scratch-test-", { cleanup: "manual" }));
  project = path.join(base, "project");
  outside = path.join(base, "outside");
  mkdirSync(project);
  mkdirSync(outside);
});
afterEach(() => {
  removeTempDirSync(base);
});

function make(file: string, content = "scratch"): string {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}
async function track(file: string): Promise<ScratchFile> {
  const found = await describeScratchFile(project, file);
  if (!found) throw new Error(`expected ${file} to be trackable`);
  return found;
}
/** A junction on Windows, which needs no special rights; a symlink elsewhere. */
function linkFolder(target: string, link: string): void {
  symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");
}
function git(...args: string[]): void {
  execFileSync("git", ["-C", project, "-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    stdio: "ignore",
  });
}

describe("isScratchName", () => {
  it.each(["report.tmp", "probe.py.tmp", "OUT.TMP"])("%s is scratch", (name) =>
    expect(isScratchName(name)).toBe(true),
  );
  it.each([
    "test_login.py",
    "login.test.ts",
    "index.ts",
    "README.md",
    "temp_converter.py",
    "scratch-card.tsx",
    "tmp_results.csv",
    "invoice.temp.pdf",
    "temp-humidity-report.csv",
    "data.scratch.csv",
    "template.html",
    "temperature.py",
    ".env",
    "tmp",
    "attempt_1.py",
    ".tmp",
  ])("%s is not scratch", (name) => expect(isScratchName(name)).toBe(false));
});

describe("deleteScratchFile", () => {
  it("deletes an untouched scratch file the agent made", async () => {
    const entry = await track(make(path.join(project, "probe.py.tmp")));
    expect(await deleteScratchFile(entry)).toBe("deleted");
    expect(existsSync(entry.file)).toBe(false);
  });

  it("leaves the folder it was in", async () => {
    const entry = await track(make(path.join(project, "work", "probe.py.tmp")));
    expect(await deleteScratchFile(entry)).toBe("deleted");
    expect(existsSync(path.join(project, "work"))).toBe(true);
  });

  it("reports a file that is already gone", async () => {
    const entry = await track(make(path.join(project, "probe.py.tmp")));
    rmSync(entry.file);
    expect(await deleteScratchFile(entry)).toBe("gone");
  });
});

describe("user files", () => {
  it("never tracks a file without a scratch name", async () => {
    expect(await describeScratchFile(project, make(path.join(project, "notes.md")))).toBeNull();
  });

  it("never tracks a file outside the chat's folder", async () => {
    expect(await describeScratchFile(project, make(path.join(outside, "x.py.tmp")))).toBeNull();
    expect(
      await describeScratchFile(project, path.join(project, "..", "outside", "x.py.tmp")),
    ).toBeNull();
  });

  it("never tracks a file whose bytes are not what the agent wrote", async () => {
    const file = make(path.join(project, "x.py.tmp"), "someone else's");
    expect(await describeScratchFile(project, file, "the agent's")).toBeNull();
  });

  it("keeps a file that was edited afterwards", async () => {
    const entry = await track(make(path.join(project, "x.py.tmp")));
    writeFileSync(entry.file, "I kept working on this");
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  });

  it("keeps a different file that took the same name", async () => {
    const entry = await track(make(path.join(project, "x.py.tmp")));
    renameSync(make(path.join(project, "replacement"), "scratch"), entry.file);
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  });

  it("keeps a file that is hard-linked from somewhere else", async () => {
    const entry = await track(make(path.join(project, "x.py.tmp")));
    linkSync(entry.file, path.join(outside, "also-this"));
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  });

  it("keeps a file named by a forged entry that points outside the chat's folder", async () => {
    const victim = make(path.join(outside, "x.py.tmp"));
    const real = await describeScratchFile(outside, victim);
    expect(await deleteScratchFile({ ...real!, root: project })).toBe("kept");
    expect(existsSync(victim)).toBe(true);
  });

  it("never deletes a folder, even one with a scratch name", async () => {
    const folder = path.join(project, "data.tmp");
    mkdirSync(folder);
    expect(await describeScratchFile(project, folder)).toBeNull();
    const entry = await track(make(path.join(project, "x.py.tmp")));
    rmSync(entry.file);
    mkdirSync(entry.file);
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  });
});

describe("repositories and worktrees", () => {
  it("never tracks anything inside .git", async () => {
    expect(
      await describeScratchFile(project, make(path.join(project, ".git", "x.pack.tmp"))),
    ).toBeNull();
  });

  it("never tracks a file inside a nested repository", async () => {
    mkdirSync(path.join(project, "vendor", "lib", ".git"), { recursive: true });
    expect(
      await describeScratchFile(project, make(path.join(project, "vendor", "lib", "x.py.tmp"))),
    ).toBeNull();
  });

  it("never tracks a file inside a linked worktree, whose .git is a file", async () => {
    make(path.join(project, "trees", "feature", ".git"), "gitdir: elsewhere");
    expect(
      await describeScratchFile(project, make(path.join(project, "trees", "feature", "x.py.tmp"))),
    ).toBeNull();
  });

  it("keeps a file whose folder became a repository later", async () => {
    const entry = await track(make(path.join(project, "work", "x.py.tmp")));
    mkdirSync(path.join(project, "work", ".git"));
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  });

  it("keeps a file git tracks", async () => {
    git("init", "-q");
    const entry = await track(make(path.join(project, "fixture.json.tmp")));
    git("add", "fixture.json.tmp");
    expect(await deleteScratchFile(entry)).toBe("kept");
    git("commit", "-qm", "keep");
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  }, 30_000);

  it("deletes an untracked scratch file inside a repository", async () => {
    git("init", "-q");
    const entry = await track(make(path.join(project, "probe.py.tmp")));
    expect(await deleteScratchFile(entry)).toBe("deleted");
  }, 30_000);

  it("keeps the file when git cannot answer", async () => {
    make(path.join(project, ".git"), "gitdir: does-not-exist");
    const entry = await track(make(path.join(project, "probe.py.tmp")));
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(entry.file)).toBe(true);
  }, 30_000);
});

describe(`links (${process.platform === "win32" ? "Windows junctions" : "symlinks"})`, () => {
  it("never tracks a file reached through a linked folder that leads outside", async () => {
    make(path.join(outside, "victim.py.tmp"));
    linkFolder(outside, path.join(project, "link"));
    expect(
      await describeScratchFile(project, path.join(project, "link", "victim.py.tmp")),
    ).toBeNull();
  });

  it("never tracks a file reached through a linked folder that stays inside", async () => {
    make(path.join(project, "real", "x.py.tmp"));
    linkFolder(path.join(project, "real"), path.join(project, "link"));
    expect(await describeScratchFile(project, path.join(project, "link", "x.py.tmp"))).toBeNull();
  });

  it("keeps the target when a tracked file's folder is swapped for a link", async () => {
    const entry = await track(make(path.join(project, "work", "x.py.tmp")));
    renameSync(path.join(project, "work"), path.join(outside, "moved"));
    linkFolder(path.join(outside, "moved"), path.join(project, "work"));
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(path.join(outside, "moved", "x.py.tmp"))).toBe(true);
  });

  it("keeps the target when the chat's folder itself is swapped for a link", async () => {
    const entry = await track(make(path.join(project, "x.py.tmp")));
    renameSync(project, path.join(outside, "moved-project"));
    linkFolder(path.join(outside, "moved-project"), project);
    expect(await deleteScratchFile(entry)).toBe("kept");
    expect(existsSync(path.join(outside, "moved-project", "x.py.tmp"))).toBe(true);
  });

  // Creating a symlink to a file needs extra rights on Windows.
  it.skipIf(process.platform === "win32")(
    "never tracks or deletes through a file symlink",
    async () => {
      const victim = make(path.join(outside, "victim.txt"));
      const link = path.join(project, "link.txt.tmp");
      symlinkSync(victim, link);
      expect(await describeScratchFile(project, link)).toBeNull();
      rmSync(link);
      const entry = await track(make(link));
      rmSync(link);
      symlinkSync(victim, link);
      expect(await deleteScratchFile(entry)).toBe("kept");
      expect(existsSync(victim)).toBe(true);
    },
  );
});

describe("ScratchCleanup", () => {
  function harness(enabled = () => true) {
    let stream: (event: AgentManagerEvent) => void = () => {};
    let lifecycle: AgentLifecycleListener = () => {};
    const service = new ScratchCleanup({
      agents: {
        subscribe: (callback) => {
          stream = callback;
          return () => {};
        },
        subscribeAgentLifecycle: (listener) => {
          lifecycle = listener;
          return () => {};
        },
        getAgent: () => ({ cwd: project }) as never,
      },
      directory: path.join(base, "state"),
      enabled,
      logger: { info: () => {}, warn: () => {} },
    });
    const call = (status: "running" | "completed" | "failed", filePath: string, content?: string) =>
      stream({
        type: "agent_stream",
        agentId: "agent-1",
        event: {
          type: "timeline",
          provider: "claude",
          item: {
            type: "tool_call",
            callId: filePath,
            name: "Write",
            status,
            error: null,
            detail: { type: "write", filePath, content },
          },
        },
      } as unknown as AgentManagerEvent);
    const writes = (name: string, content = "scratch") => {
      const file = path.join(project, name);
      call("running", file, content);
      make(file, content);
      call("completed", file, content);
      return file;
    };
    const end = async (type: "archived" | "deleted" | "closed") => {
      await service.settled();
      await lifecycle({ type, agentId: "agent-1" });
      await service.settled();
    };
    return { call, writes, end };
  }

  it.each(["archived", "deleted"] as const)(
    "deletes what the agent created when the chat is %s",
    async (type) => {
      const { writes, end } = harness();
      const file = writes("probe.py.tmp");
      await end(type);
      expect(existsSync(file)).toBe(false);
    },
  );

  it("does nothing when the agent is only closed", async () => {
    const { writes, end } = harness();
    const file = writes("probe.py.tmp");
    await end("closed");
    expect(existsSync(file)).toBe(true);
  });

  it("never touches a scratch-named file that existed before the agent wrote to it", async () => {
    const { call, end } = harness();
    const file = make(path.join(project, "mine.py.tmp"), "mine");
    call("running", file, "replaced");
    writeFileSync(file, "replaced");
    call("completed", file, "replaced");
    await end("archived");
    expect(existsSync(file)).toBe(true);
  });

  it("never touches a file whose write was not seen starting", async () => {
    const { call, end } = harness();
    const file = make(path.join(project, "unknown.py.tmp"));
    call("completed", file, "scratch");
    await end("archived");
    expect(existsSync(file)).toBe(true);
  });

  it("never touches a file from a write that failed", async () => {
    const { call, end } = harness();
    const file = path.join(project, "race.py.tmp");
    call("running", file);
    make(file, "made by someone else");
    call("failed", file);
    await end("archived");
    expect(existsSync(file)).toBe(true);
  });

  it("tracks nothing while the switch is off", async () => {
    let on = false;
    const { writes, end } = harness(() => on);
    const file = writes("probe.py.tmp");
    on = true;
    await end("archived");
    expect(existsSync(file)).toBe(true);
  });

  it("deletes nothing once the switch is turned off", async () => {
    let on = true;
    const { writes, end } = harness(() => on);
    const file = writes("probe.py.tmp");
    await new Promise((resolve) => setTimeout(resolve, 50));
    on = false;
    await end("archived");
    expect(existsSync(file)).toBe(true);
  });
});
