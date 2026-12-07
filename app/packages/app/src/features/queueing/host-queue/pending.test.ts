import { describe, expect, it } from "vitest";
import { hostHoldsMessages } from "./pending";

type Client = NonNullable<Parameters<typeof hostHoldsMessages>[0]>;

function client(hasQueue: boolean, list: () => Promise<{ items: unknown[] }>): Client {
  return {
    getLastServerInfoMessage: () => ({ features: { agentMessageQueue: hasQueue } }),
    listAgentQueue: list,
  } as unknown as Client;
}

describe("hostHoldsMessages", () => {
  it("reports a chat with a waiting message", async () => {
    expect(
      await hostHoldsMessages(
        client(true, async () => ({ items: [{}] })),
        "a",
      ),
    ).toBe(true);
    expect(
      await hostHoldsMessages(
        client(true, async () => ({ items: [] })),
        "a",
      ),
    ).toBe(false);
  });

  it("asks nothing of a host without a queue", async () => {
    const older = client(false, async () => {
      throw new Error("Update the host");
    });
    expect(await hostHoldsMessages(older, "a")).toBe(false);
  });

  it("keeps the chat when the host cannot answer", async () => {
    const offline = client(true, async () => {
      throw new Error("disconnected");
    });
    expect(await hostHoldsMessages(offline, "a")).toBe(true);
    expect(await hostHoldsMessages(null, "a")).toBe(true);
  });
});
