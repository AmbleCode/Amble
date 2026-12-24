import { Command } from "commander";
import { describe, expect, it } from "vitest";
import { completionCandidates, completionScript } from "./index.js";
import { configureNavigationHelp, commandHelp } from "../../navigation/index.js";

function fixture() {
  const root = new Command("amble").option("--host <host>").option("--json");
  const project = root.command("project").description("Manage projects");
  project.command("create [path]").option("--name <name>");
  project.command("ls").alias("list");
  root.command("worktree", { hidden: true });
  root.command("chat").description("Start chat");
  root.command("provider").command("models <provider>");
  configureNavigationHelp(root);
  return root;
}

describe("offline navigation and shell completion", () => {
  it("completes real commands, nested commands, aliases, and global flags", () => {
    const root = fixture();
    expect(completionCandidates(root, ["p"])).toEqual(["project", "provider"]);
    expect(completionCandidates(root, ["project", "l"])).toEqual(["list", "ls"]);
    expect(completionCandidates(root, ["project", "create", "--n"])).toEqual(["--name"]);
    expect(completionCandidates(root, ["--host", "devbox:6767", "project", ""])).toContain(
      "create",
    );
    expect(completionCandidates(root, ["project", "--j"])).toEqual(["--json"]);
  });
  it("does not reveal hidden commands or interpret positional arguments as commands", () => {
    const root = fixture();
    expect(completionCandidates(root, [""])).not.toContain("worktree");
    expect(completionCandidates(root, ["project", "create", "folder", ""])).not.toContain("create");
    expect(completionCandidates(root, ["--host", ""])).toEqual([]);
  });
  it("groups root help while retaining nested help and aliases", () => {
    const root = fixture();
    expect(root.helpInformation()).toContain("Start here:");
    expect(root.helpInformation()).toContain("Projects and apps:");
    expect(root.helpInformation()).not.toContain("worktree");
    expect(commandHelp(root, "project create")).toContain("--name");
    expect(commandHelp(root, "project list")).toContain("project ls");
    expect(commandHelp(root, "project missing")).toContain("Unknown command");
  });
  it.each(["bash", "zsh", "fish", "powershell"])(
    "generates %s completion from the offline query",
    (shell) => {
      expect(completionScript(shell)).toContain("completion candidates");
      expect(completionScript(shell)).not.toContain("eval");
    },
  );
  it("rejects unsupported shells", () => {
    expect(() => completionScript("cmd")).toThrow();
  });
});
