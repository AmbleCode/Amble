import { describe, expect, it } from "vitest";
import { parseAskScreenLink } from "./links";
import { createShortcutRunner } from "./shortcuts";

function runner(active = true) {
  const opened: string[] = [];
  const shortcuts = createShortcutRunner({
    open: async (url) => void opened.push(url),
    appActive: () => active,
    scheme: "amble",
    createToken: () => "t1",
    timeoutMs: 1_000,
  });
  return { shortcuts, opened };
}

describe("Shortcut runs", () => {
  it("passes the name and input whole and resolves with what comes back", async () => {
    const { shortcuts, opened } = runner();
    const result = shortcuts.run("Lights & music", "a=b?c");
    expect(opened[0]).toContain("name=Lights%20%26%20music&input=text&text=a%3Db%3Fc");
    expect(shortcuts.handle("amble://shortcut-result/done?token=t1&result=ok")).toBe(true);
    await expect(result).resolves.toBe("ok");
  });

  it("ignores an answer with another run's token", async () => {
    const { shortcuts } = runner();
    const result = shortcuts.run("Lights", undefined);
    shortcuts.handle("amble://shortcut-result/done?token=guess&result=forged");
    shortcuts.handle("amble://shortcut-result/cancelled?token=t1");
    await expect(result).rejects.toMatchObject({ code: "declined" });
  });

  it("does not try while Amble is off screen", async () => {
    const { shortcuts, opened } = runner(false);
    await expect(shortcuts.run("Lights", undefined)).rejects.toMatchObject({ code: "not_open" });
    expect(opened).toEqual([]);
  });
});

describe("ask about my screen link", () => {
  it("accepts a bare file name only", () => {
    expect(parseAskScreenLink("amble://ask-screen?file=1A2B-3C.jpg")).toEqual({
      fileName: "1A2B-3C.jpg",
      mimeType: "image/jpeg",
    });
    expect(parseAskScreenLink("amble://ask-screen?file=../secrets.png")).toBeNull();
    expect(parseAskScreenLink("amble://ask-screen?file=a%2Fb.png")).toBeNull();
  });
});
