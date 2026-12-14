import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDotComputerServerId } from "./computer/resolve-computer";
import { dotsRepository } from "./device-store";
import { homeOf } from "./host-sync/ownership";
import { emptyDotsData } from "./model";
import { chooseNewBotComputer, newBotComputerStanding } from "./new-bot-computer";
import { createNamedBot } from "./next/new-bot";

vi.mock("./device-store", async () => {
  const { emptyDotsData: empty } = await import("./model");
  let data = empty();
  return {
    dotsRepository: {
      getSnapshot: () => ({ data }),
      change: (run: (current: typeof data) => typeof data) => {
        data = run(data);
        return true;
      },
    },
  };
});

const FULL = ["daemon.manage"];

describe("newBotComputerStanding", () => {
  it("takes a Bot only on a connected computer that keeps Bots for this device", () => {
    const ready = { connection: "online", permissions: FULL, botSync: true };
    expect(newBotComputerStanding(ready)).toBe("ready");
    expect(newBotComputerStanding({ ...ready, connection: "offline" })).toBe("offline");
    expect(newBotComputerStanding({ ...ready, connection: "error" })).toBe("offline");
    expect(newBotComputerStanding({ ...ready, connection: "connecting" })).toBe("connecting");
    expect(newBotComputerStanding({ ...ready, permissions: undefined })).toBe("connecting");
    expect(newBotComputerStanding({ ...ready, permissions: [] })).toBe("denied");
    expect(newBotComputerStanding({ ...ready, botSync: false })).toBe("denied");
    expect(newBotComputerStanding({ ...ready, botSync: undefined })).toBe("update");
  });
});

describe("chooseNewBotComputer", () => {
  const computers = [
    { serverId: "a", standing: "offline" as const },
    { serverId: "b", standing: "ready" as const },
    { serverId: "c", standing: "ready" as const },
  ];

  it("starts on the current computer, else the first that can take a Bot", () => {
    expect(chooseNewBotComputer(computers, null, "c")?.serverId).toBe("c");
    expect(chooseNewBotComputer(computers, null, "a")?.serverId).toBe("b");
    expect(chooseNewBotComputer(computers, null, null)?.serverId).toBe("b");
  });

  it("keeps a picked computer even after it goes offline", () => {
    expect(chooseNewBotComputer(computers, "a", "c")?.serverId).toBe("a");
  });

  it("names a computer when none can take a Bot, and nothing when none is saved", () => {
    expect(chooseNewBotComputer(computers.slice(0, 1), null, null)?.serverId).toBe("a");
    expect(chooseNewBotComputer([], null, null)).toBeNull();
  });
});

describe("createNamedBot", () => {
  beforeEach(() => {
    dotsRepository.change(() => emptyDotsData());
  });
  const fields = { name: "Planner", title: "", instructions: "Plan." };
  const made = () => dotsRepository.getSnapshot().data.dots[0]!;

  it("puts the Bot on the picked computer, with no workspace, source or settings", async () => {
    await createNamedBot({ ...fields, runsOn: "laptop" });
    expect(made().computerBinding).toEqual({
      serverId: "laptop",
      workspaceId: null,
      source: null,
    });
    expect(made().policy).toBeUndefined();
    // Its chats start there, and only that computer is sent the Bot.
    expect(resolveDotComputerServerId(made(), [])).toBe("laptop");
    expect(homeOf("bots", made(), { bots: [made()] } as never)).toBe("laptop");
  });

  it("names no computer when this device has none saved", async () => {
    await createNamedBot(fields);
    expect(made().computerBinding).toBeUndefined();
  });
});
