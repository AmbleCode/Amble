import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { botNotificationMuted, FileBotNotifyStore } from "./bot-notify.js";

let directory: string;
beforeEach(async () => {
  directory = await createTempDir("bot-notify-", { cleanup: "manual" });
});
afterEach(() => removeTempDir(directory));

describe("Bot notification levels", () => {
  it("keeps a level across a restart and drops the row for everything", async () => {
    await new FileBotNotifyStore(directory).set("scout", "none");
    const reopened = new FileBotNotifyStore(directory);
    expect(await reopened.list()).toEqual([{ dotId: "scout", level: "none" }]);
    expect(await reopened.set("scout", "all")).toEqual([]);
  });

  it("lets only questions and approvals through when only needed", () => {
    expect(botNotificationMuted("needsInput", "permission")).toBe(false);
    expect(botNotificationMuted("needsInput", "finished")).toBe(true);
    expect(botNotificationMuted("none", "permission")).toBe(true);
    expect(botNotificationMuted("all", "error")).toBe(false);
  });
});
