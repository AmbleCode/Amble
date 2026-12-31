import { describe, expect, it, vi } from "vitest";
import type { LanguageServiceResult } from "@getpaseo/protocol/language-services";
import { LanguageSession, splice, type LanguageServiceSend } from "./session";

function sessionWith(...results: LanguageServiceResult[]) {
  const send = vi.fn<LanguageServiceSend>(async () => results.shift() ?? { state: "ready" });
  return { send, session: new LanguageSession({ send, cwd: "/p", path: "a.ts" }) };
}

describe("LanguageSession", () => {
  it("sends the file once, then only what changed", async () => {
    const { send, session } = sessionWith({ state: "ready" });
    await session.refresh();
    await session.query("diagnostics", "const a = 1;");
    await session.query("diagnostics", "const ab = 1;");
    await session.query("diagnostics", "const ab = 1;");
    expect(send.mock.calls.slice(1).map(([input]) => input.document)).toEqual([
      { version: 1, content: "const a = 1;" },
      { version: 2, change: { baseVersion: 1, from: 7, to: 7, insert: "b" } },
      { version: 2 },
    ]);
  });

  it("resends the whole file when the host no longer holds it", async () => {
    const { send, session } = sessionWith(
      { state: "ready" },
      { state: "ready" },
      { state: "content_needed" },
      { state: "ready", hover: "number" },
    );
    await session.refresh();
    await session.query("hover", "a", { line: 0, character: 0 });
    const result = await session.query("hover", "ab", { line: 0, character: 0 });
    expect(result?.hover).toBe("number");
    expect(send.mock.lastCall![0].document).toEqual({ version: 3, content: "ab" });
  });

  it("sends no file until a server or the built-in basics can answer", async () => {
    const { send, session } = sessionWith({ state: "ask" });
    await session.refresh();
    expect(await session.query("completion", "a", { line: 0, character: 1 })).toBeNull();
    expect(await session.query("diagnostics", "a")).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("allows exactly the program it showed", async () => {
    const server = { name: "gopls", executable: "/bin/gopls", source: "computer" };
    const { send, session } = sessionWith({ state: "ask", server }, { state: "ready", server });
    await session.refresh();
    await session.allow();
    expect(send.mock.lastCall![0]).toMatchObject({ action: "allow", executable: "/bin/gopls" });
    expect(session.getSnapshot().state).toBe("ready");
  });

  it("never uploads a file over the size limit", async () => {
    const { send, session } = sessionWith({ state: "ready" });
    await session.refresh();
    expect(await session.query("diagnostics", "x".repeat(512 * 1024 + 1))).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("splice", () => {
  it.each([
    ["", "abc"],
    ["abc", ""],
    ["aaaa", "aa"],
    ["aa", "aaaa"],
    ["hello world", "hello there world"],
  ])("turns %j into %j", (before, after) => {
    const { from, to, insert } = splice(before, after);
    expect(before.slice(0, from) + insert + before.slice(to)).toBe(after);
  });
});
