import { describe, expect, it } from "vitest";
import type { PhoneDataExecuteRequest } from "@getpaseo/protocol/phone-data";
import { PhoneDataBroker, type PhoneDataClient } from "./broker.js";

function phone(input: Partial<PhoneDataClient> & { id: string; clientId: string }) {
  const sent: PhoneDataExecuteRequest[] = [];
  const client: PhoneDataClient = {
    owner: false,
    deviceName: input.id,
    offers: [{ kind: "calendar", write: false }],
    send: (request) => sent.push(request),
    ...input,
  };
  return { client, sent };
}

const read = { op: "calendar.events", args: {} } as const;
const answering = (id: string) => new Set([id]);

describe("PhoneDataBroker", () => {
  it("asks the phone of the person the agent is working for and returns its answer", async () => {
    const broker = new PhoneDataBroker({ createRequestId: () => "r1" });
    const mine = phone({ id: "p1", clientId: "me" });
    broker.register(mine.client);
    broker.noteRequester("agent", { clientId: "me", owner: false });

    const answer = broker.execute({ agentId: "agent", ...read });
    expect(mine.sent[0]).toMatchObject({ requestId: "r1", op: "calendar.events" });
    broker.receiveResponse({ requestId: "r1", ok: true, data: [1] }, answering("p1"));

    await expect(answer).resolves.toEqual({ ok: true, data: [1], deviceName: "p1" });
  });

  it("ignores an answer from a connection the request was not sent to", async () => {
    const broker = new PhoneDataBroker({ createRequestId: () => "r1", readTimeoutMs: 20 });
    broker.register(phone({ id: "p1", clientId: "me" }).client);
    broker.noteRequester("agent", { clientId: "me", owner: false });

    const answer = broker.execute({ agentId: "agent", ...read });
    broker.receiveResponse({ requestId: "r1", ok: true, data: "forged" }, answering("p2"));

    await expect(answer).resolves.toMatchObject({ ok: false, code: "not_open" });
  });

  it("reaches no phone for an agent nobody has written to", async () => {
    const broker = new PhoneDataBroker();
    const owners = phone({ id: "p1", clientId: "me", owner: true });
    broker.register(owners.client);

    await expect(broker.execute({ agentId: "agent", ...read })).resolves.toMatchObject({
      code: "not_shared",
    });
    expect(owners.sent).toEqual([]);
  });

  it("keeps the owner's phone from another person, and from a shared-chat guest", () => {
    const broker = new PhoneDataBroker();
    broker.register(phone({ id: "p1", clientId: "owner-phone", owner: true }).client);

    broker.noteRequester("agent", { clientId: "teammate", owner: false });
    expect(broker.phones("agent")).toEqual([]);
    broker.noteRequester("agent", { clientId: "owner-desktop", owner: true });
    expect(broker.phones("agent")).toHaveLength(1);
    broker.noteRequester("agent", null);
    expect(broker.phones("agent")).toEqual([]);
  });

  it("lets a subagent follow its parent but not past a guest", () => {
    const broker = new PhoneDataBroker({
      resolveParentAgentId: (id) => (id === "child" ? "parent" : null),
    });
    broker.register(phone({ id: "p1", clientId: "me" }).client);
    broker.noteRequester("parent", { clientId: "me", owner: false });
    expect(broker.phones("child")).toHaveLength(1);
    broker.noteRequester("child", null);
    expect(broker.phones("child")).toEqual([]);
  });

  it("refuses a kind that is off, and a change when only reading is allowed", async () => {
    const broker = new PhoneDataBroker();
    const mine = phone({ id: "p1", clientId: "me" });
    broker.register(mine.client);
    broker.noteRequester("agent", { clientId: "me", owner: false });

    for (const op of ["contacts.list", "calendar.add"] as const) {
      await expect(broker.execute({ agentId: "agent", op, args: {} })).resolves.toMatchObject({
        code: "not_shared",
      });
    }
    expect(mine.sent).toEqual([]);
  });

  it("asks which phone when two share the same kind", async () => {
    const broker = new PhoneDataBroker();
    broker.register(phone({ id: "p1", clientId: "me", owner: true }).client);
    broker.register(phone({ id: "p2", clientId: "tablet", owner: true }).client);
    broker.noteRequester("agent", { clientId: "me", owner: true });

    await expect(broker.execute({ agentId: "agent", ...read })).resolves.toMatchObject({
      code: "ambiguous",
    });
  });

  it("fails a waiting request when its phone leaves", async () => {
    const broker = new PhoneDataBroker();
    const unregister = broker.register(phone({ id: "p1", clientId: "me" }).client);
    broker.noteRequester("agent", { clientId: "me", owner: false });

    const answer = broker.execute({ agentId: "agent", ...read });
    unregister();

    await expect(answer).resolves.toMatchObject({ ok: false, code: "not_open" });
  });
});
