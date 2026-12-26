import { expect, test, vi } from "vitest";
import type { BotComputerRequest, BotComputerStatus } from "@getpaseo/protocol/bot-computer";
import { allowBotBrowserAccess } from "./allow-browser-access";

const target = { serverId: "s", agentId: "a", dotId: "d", workspaceId: "w" };

function computer(tabs: string[], failure = "BOT_COMPUTER_SOURCE_UNAVAILABLE") {
  return vi.fn(async (request: BotComputerRequest) => {
    if (request.action === "grant" && !tabs.includes(request.browserId)) throw new Error(failure);
    return { grant: null } as unknown as BotComputerStatus;
  });
}
const granted = (request: ReturnType<typeof computer>) =>
  request.mock.calls.slice(1).map(([sent]) => ("browserId" in sent ? sent.browserId : sent.action));

test("the tab the Bot is using comes before the saved one", async () => {
  const request = computer(["driven", "saved"]);
  await allowBotBrowserAccess({ target, browserIds: ["driven", "saved"], request });
  expect(granted(request)).toEqual(["driven"]);
});

test("a tab the computer no longer has is passed over", async () => {
  const request = computer(["saved"]);
  await allowBotBrowserAccess({ target, browserIds: ["driven", "saved"], request });
  expect(granted(request)).toEqual(["driven", "saved"]);
});

test("closed tabs are reported, never swapped for an empty browser", async () => {
  const request = computer([]);
  await expect(allowBotBrowserAccess({ target, browserIds: ["saved"], request })).rejects.toThrow(
    "BOT_COMPUTER_SOURCE_UNAVAILABLE",
  );
  expect(granted(request)).toEqual(["saved"]);
});

test("a refusal stops at once", async () => {
  const request = computer([], "BOT_COMPUTER_DENIED");
  await expect(
    allowBotBrowserAccess({ target, browserIds: ["driven", "saved"], request }),
  ).rejects.toThrow("BOT_COMPUTER_DENIED");
  expect(granted(request)).toEqual(["driven"]);
});

test("with no tab to name, the computer opens its own browser", async () => {
  const request = computer([]);
  await allowBotBrowserAccess({ target, browserIds: [undefined], request });
  expect(granted(request)).toEqual(["grant_host_browser"]);
});
