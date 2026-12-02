import { describe, expect, it } from "vitest";
import { GIT_HELP_TOPICS, gitHelpManualUrl, searchGitHelp } from "./content";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import { ru } from "@/features/navigation/i18n-overlay/locales/ru";
import { ar } from "@/features/navigation/i18n-overlay/locales/ar";

describe("Git help discovery", () => {
  it("provides distinct Russian and Arabic translations for all fifteen help controls", () => {
    const english = en.panels.repository.help;
    expect(Object.keys(english)).toHaveLength(15);
    for (const translated of [ru.panels.repository.help, ar.panels.repository.help]) {
      expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english) as (keyof typeof english)[]) {
        expect(translated[key]).not.toBe(english[key]);
        expect(translated[key].trim().length).toBeGreaterThan(0);
        expect(translated[key].match(/\{\{[^}]+\}\}/gu) ?? []).toEqual(
          english[key].match(/\{\{[^}]+\}\}/gu) ?? [],
        );
      }
    }
  });
  it("finds advanced operations by command and concept, with all-word matching", () => {
    expect(searchGitHelp("  REBASE --abort ").map((topic) => topic.id)).toContain("rebase");
    expect(searchGitHelp("reflog").map((topic) => topic.id)).toContain("recover");
    expect(searchGitHelp("staging").map((topic) => topic.id)).toContain("commits");
    expect(searchGitHelp("zzno-such-topic")).toEqual([]);
    expect(searchGitHelp(" ")).toEqual(GIT_HELP_TOPICS);
  });
  it("covers the requested advanced workflows and keeps related destinations valid", () => {
    const ids = new Set(GIT_HELP_TOPICS.map((topic) => topic.id));
    expect(ids.size).toBe(GIT_HELP_TOPICS.length);
    for (const id of [
      "merge",
      "rebase",
      "merge-or-rebase",
      "interactive-rebase",
      "conflicts",
      "stash",
      "cherry-pick",
      "revert",
      "reset",
      "recover",
      "tags",
      "worktrees",
    ])
      expect(ids.has(id)).toBe(true);
    for (const topic of GIT_HELP_TOPICS) {
      for (const id of topic.related) expect(ids.has(id)).toBe(true);
      expect(topic.inAmble.length).toBeGreaterThan(0);
      expect(topic.steps.length).toBeGreaterThan(0);
      expect(topic.caution.length).toBeGreaterThan(0);
      expect(gitHelpManualUrl(topic)).toMatch(/^https:\/\/git-scm\.com\/docs\/[a-z-]+$/u);
    }
  });
  it("distinguishes refresh and terminal-only workflows without restoring the extension", () => {
    const sync = GIT_HELP_TOPICS.find((topic) => topic.id === "sync")!;
    expect(sync.inAmble).toContain("does not run git fetch");
    expect(GIT_HELP_TOPICS.find((topic) => topic.id === "rebase")!.inAmble).toContain(
      "terminal workflow",
    );
    expect(JSON.stringify(GIT_HELP_TOPICS)).not.toMatch(/GitDesktop|Rust|install.*extension/iu);
    const recover = GIT_HELP_TOPICS.find((topic) => topic.id === "recover")!;
    expect(recover.caution).toContain("expire");
    expect(recover.caution).toContain("uncommitted");
    expect(recover.commands.some((line) => line.startsWith("git reset --hard"))).toBe(false);
  });
  it("directs branch switching to the current branch selector", () => {
    const start = GIT_HELP_TOPICS.find((topic) => topic.id === "start")!;
    expect(start.inAmble).toContain(
      "opens with Changes and keeps History, Worktrees and Pull request",
    );
    expect(start.inAmble).toContain("Current branch selector");
    expect(start.inAmble).not.toContain("History, Branches");
    const branches = GIT_HELP_TOPICS.find((topic) => topic.id === "branches")!;
    expect(branches.inAmble).toContain("Current branch selector");
    expect(branches.inAmble).not.toContain("or Branches");
    expect(branches.commands.length).toBeGreaterThan(0);
  });
  it("distinguishes stage-all commits from manual selective commits and reviewed working discard", () => {
    const commits = GIT_HELP_TOPICS.find((topic) => topic.id === "commits")!;
    expect(commits.inAmble).toContain("stages all eligible changes, including untracked files");
    expect(commits.inAmble).toContain("generates the commit message");
    expect(commits.caution).toContain("Git actions > Commit stages all eligible changes again");
    expect(commits.steps.join(" ")).toContain("run git commit in that same terminal");
    expect(commits.inAmble).toContain("existing index without staging other files");
    expect(commits.caution).toContain("manual Changes composer");
    expect(commits.caution).toContain(
      "tracked files restore from the current index, preserving staged changes",
    );
    expect(commits.caution).toContain(
      "deleting untracked files requires acknowledgement and cannot be recovered from Git",
    );
  });
});
