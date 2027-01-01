import { expect, test } from "vitest";
import { automaticChatUnloadGraceMs, finishedChatCanUnload, hiddenChat } from "./index.js";

const hidden = {
  labels: { "amble.chat.visibility": JSON.stringify({ visible: false, changeId: "hide-1" }) },
};

test.each([
  [hidden, {}, false, 600_000],
  [{ labels: {} }, {}, false, undefined],
  [{ labels: { "amble.chat.visibility": '{"visible":true}' } }, {}, false, undefined],
  [{ labels: { "amble.chat.visibility": "broken" } }, {}, false, undefined],
  [{ labels: { "amble.chat.visibility": '{"visible":"false"}' } }, {}, false, undefined],
  [{ labels: {}, archivedAt: "2026-10-22" }, {}, false, 600_000],
  [{ labels: { ...hidden.labels, "amble.open-agent-tab.device": "true" } }, {}, false, undefined],
  [hidden, { autoUnloadHiddenChats: false }, false, undefined],
  [hidden, { hiddenChatUnloadGraceMinutes: 30 }, false, 1_800_000],
  [hidden, { hiddenChatUnloadGraceMinutes: 0 }, false, undefined],
  [{ labels: {} }, {}, true, undefined],
  [{ labels: {} }, { unloadChatsUnderMemoryPressure: true }, false, undefined],
  [{ labels: {} }, { unloadChatsUnderMemoryPressure: true }, true, 600_000],
] as const)("policy visibility/settings/pressure %#", (candidate, settings, pressure, expected) => {
  expect(automaticChatUnloadGraceMs(candidate, settings, pressure)).toBe(expected);
});

test.each(["running", "initializing", "error", "closed"])(
  "only idle lifecycle qualifies: %s",
  (status) => {
    expect(
      finishedChatCanUnload({
        status,
        ownedWork: false,
        externalWork: false,
        providerSafety: "safe",
      }),
    ).toBe(false);
  },
);
test("manager-owned work blocks release", () => {
  expect(
    finishedChatCanUnload({
      status: "idle",
      ownedWork: true,
      externalWork: false,
      providerSafety: "safe",
    }),
  ).toBe(false);
});
test("external work blocks release", () => {
  expect(
    finishedChatCanUnload({
      status: "idle",
      ownedWork: false,
      externalWork: true,
      providerSafety: "safe",
    }),
  ).toBe(false);
});
test.each(["busy", "unknown", undefined] as const)(
  "unknown or busy native work retains runtime: %s",
  (providerSafety) => {
    expect(
      finishedChatCanUnload({
        status: "idle",
        ownedWork: false,
        externalWork: false,
        providerSafety,
      }),
    ).toBe(false);
  },
);
test("safe finished chat qualifies without changing visibility metadata", () => {
  const before = JSON.stringify(hidden);
  expect(hiddenChat(hidden)).toBe(true);
  expect(
    finishedChatCanUnload({
      status: "idle",
      ownedWork: false,
      externalWork: false,
      providerSafety: "safe",
    }),
  ).toBe(true);
  expect(JSON.stringify(hidden)).toBe(before);
});

const visible = { labels: { "amble.chat.visibility": '{"visible":true}' } };

test.each([
  [visible, { idleChatUnloadAfterMinutes: 2 }, 120_000],
  [{ labels: {} }, { idleChatUnloadAfterMinutes: 5 }, 300_000],
  [visible, { idleChatUnloadAfterMinutes: 0 }, undefined],
  [visible, {}, undefined],
  [visible, { idleChatUnloadAfterMinutes: -1 }, undefined],
  [visible, { idleChatUnloadAfterMinutes: 1.5 }, undefined],
  [visible, { idleChatUnloadAfterMinutes: 1441 }, undefined],
  [hidden, { idleChatUnloadAfterMinutes: 2 }, 120_000],
  [hidden, { idleChatUnloadAfterMinutes: 30 }, 600_000],
  [hidden, { idleChatUnloadAfterMinutes: 2, autoUnloadHiddenChats: false }, 120_000],
] as const)(
  "idle setting applies to visible and hidden chats %#",
  (candidate, settings, expected) => {
    expect(automaticChatUnloadGraceMs(candidate, settings, false)).toBe(expected);
  },
);
