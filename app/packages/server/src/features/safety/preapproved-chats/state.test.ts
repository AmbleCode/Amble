// Cases adapted from Hermes Agent tests (MIT, Copyright (c) 2025 Nous Research) for
// approval/preapproved.py at commit 7978c0979, plus Amble-written cases.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { createPreapprovedChats, formatSkipped, PREAPPROVED_FILE, SKIPPED_MAX } from "./state.js";

const dirs: string[] = [];
function home(): string {
  const dir = createTempDirSync("preapproved-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

describe("hermes-conduit preapproved-only chat state", () => {
  it("refuses nothing while off and records what it skipped while on", () => {
    const chats = createPreapprovedChats({ home: home(), now: () => 5 });
    expect(chats.refuse("a", "command", "ls")).toBeNull();
    expect(chats.enable("a")).toBe(true);
    expect(chats.enable("a")).toBe(false);
    expect(chats.refuse("a", "command", "rm   -rf\n x")).toContain("NOT approved");
    expect(chats.report("a")).toEqual({
      agentId: "a",
      enabled: true,
      items: [{ kind: "command", target: "rm -rf x", at: 5 }],
      total: 1,
    });
    expect(chats.isActive("b")).toBe(false);
  });

  it("masks a credential before it is stored or shown to the model", () => {
    const chats = createPreapprovedChats({ home: home() });
    chats.enable("a");
    const secret = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
    const message = chats.refuse("a", "command", `curl -H "Authorization: Bearer ${secret}" x`);
    expect(message).not.toContain(secret);
    expect(JSON.stringify(chats.report("a"))).not.toContain(secret);
  });

  it("keeps the latest items, counts every one and says how many the list left out", () => {
    const chats = createPreapprovedChats({ home: home() });
    chats.enable("a");
    for (let i = 0; i < SKIPPED_MAX + 5; i += 1) chats.refuse("a", "command", `c${i}`);
    const report = chats.report("a");
    expect(report.items).toHaveLength(SKIPPED_MAX);
    expect(report.items[0]?.target).toBe("c5");
    expect(report.total).toBe(SKIPPED_MAX + 5);
    expect(formatSkipped(report)).toContain("5 earlier item(s) not kept");
  });

  it("returns and clears the report when turned off", () => {
    const chats = createPreapprovedChats({ home: home() });
    chats.enable("a");
    chats.refuse("a", "tool call", "x");
    expect(chats.disable("a")).toMatchObject({ enabled: false, total: 1 });
    expect(chats.report("a")).toMatchObject({ enabled: false, total: 0, items: [] });
    expect(formatSkipped(chats.report("a"))).toContain("none");
  });

  it("bounds a long target to one line", () => {
    const chats = createPreapprovedChats({ home: home() });
    chats.enable("a");
    chats.refuse("a", "command", `${"x".repeat(500)}\nsecond`);
    expect(chats.report("a").items[0]?.target).toHaveLength(200);
  });
});

describe("preapproved-only chat persistence (Amble)", () => {
  it("keeps the mode across a restart so prompts do not quietly return", async () => {
    const dir = home();
    const first = createPreapprovedChats({ home: dir });
    first.enable("a");
    first.refuse("a", "command", "ls");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(JSON.parse(readFileSync(path.join(dir, PREAPPROVED_FILE), "utf8")).chats.a.total).toBe(
      1,
    );
    const second = createPreapprovedChats({ home: dir });
    expect(second.isActive("a")).toBe(true);
    expect(second.report("a").total).toBe(1);
  });

  it("starts empty when the file cannot be read", () => {
    const chats = createPreapprovedChats({ home: path.join(home(), "missing") });
    expect(chats.isActive("a")).toBe(false);
  });
});
